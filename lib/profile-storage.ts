import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Allergen, Diet, Profile } from "@/lib/types";

/** 사용자가 여행 중 기억하기를 명시적으로 켠 경우에만 쓰는 장기 저장 키. */
export const PROFILE_STORAGE_KEY = "eatsafe.profile.v2";
/** 기본 저장소. 탭 세션이 끝나면 브라우저가 정리한다. */
export const PROFILE_SESSION_STORAGE_KEY = "eatsafe.profile.session.v2";
/** v1 프로필을 발견하면 복원하지 않고 제거하기 위한 마이그레이션 키. */
export const LEGACY_PROFILE_STORAGE_KEY = "eatsafe.profile.v1";

/** 여행 기간을 정하지 않은 사용자의 기본 보관 일수. */
export const DEFAULT_TRIP_DAYS = 7;
export const MIN_TRIP_DAYS = 1;
/** 기기 로컬 보관이라도 무한정 남기지 않는다. */
export const MAX_TRIP_DAYS = 30;
export const TRIP_DAY_OPTIONS = [3, 5, 7, 10, 14, 21, 30] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** @deprecated 여행 기간 기반 만료로 대체됐다. 기존 저장분 호환용으로만 남긴다. */
export const PROFILE_STORAGE_TTL_MS = DEFAULT_TRIP_DAYS * DAY_MS;

export function normalizeTripDays(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_TRIP_DAYS;
  return Math.min(MAX_TRIP_DAYS, Math.max(MIN_TRIP_DAYS, Math.round(value)));
}

export function profileTtlMs(profile: Profile): number {
  return normalizeTripDays(profile.tripDays) * DAY_MS;
}

interface StoredProfileEnvelope {
  version: 2;
  savedAt: number;
  expiresAt: number;
  profile: Profile;
}

export type StoredProfileResult =
  | { status: "empty" | "expired" | "invalid" }
  | { status: "restored"; profile: Profile; savedAt: number; expiresAt: number };

const allergenIds = new Set<Allergen>(ALLERGEN_TAXONOMY.map((item) => item.id));
// 할랄은 인증·도축·조리환경까지 확인해야 하므로 현재 재료 기반 판정 범위에서 제외한다.
const dietIds = new Set<Diet>(["vegetarian", "vegan", "no-pork", "no-beef"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function sanitizeProfile(value: unknown): Profile | null {
  if (!isRecord(value) || !Array.isArray(value.allergies) || !Array.isArray(value.diets)) return null;
  if (value.language !== "ko" && value.language !== "en" && value.language !== "ja" && value.language !== "zh") return null;
  if (typeof value.accessibilityMode !== "boolean") return null;

  const allergies = [...new Set(value.allergies.filter((item): item is Allergen => typeof item === "string" && allergenIds.has(item as Allergen)))];
  const diets = [...new Set(value.diets.filter((item): item is Diet => typeof item === "string" && dietIds.has(item as Diet)))];
  const foodAllergens = Array.isArray(value.foodAllergens)
    ? [...new Set(value.foodAllergens.filter((item): item is string => typeof item === "string" && FOOD_ALLERGEN_BY_ID.has(item)))]
    : [];
  for (const sourceId of foodAllergens) {
    const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
    if (official && !allergies.includes(official)) allergies.push(official);
  }

  return {
    language: value.language,
    allergies,
    foodAllergens,
    diets,
    accessibilityMode: value.accessibilityMode,
    tripDays: normalizeTripDays(value.tripDays),
  };
}

export function serializeStoredProfile(profile: Profile, now = Date.now()): { raw: string; expiresAt: number } {
  const expiresAt = now + profileTtlMs(profile);
  const minimalProfile = sanitizeProfile(profile);
  if (!minimalProfile) throw new Error("유효하지 않은 프로필은 저장할 수 없습니다.");
  const envelope: StoredProfileEnvelope = { version: 2, savedAt: now, expiresAt, profile: minimalProfile };
  return { raw: JSON.stringify(envelope), expiresAt };
}

export function readStoredProfile(raw: string | null, now = Date.now()): StoredProfileResult {
  if (!raw) return { status: "empty" };

  try {
    const envelope = JSON.parse(raw) as unknown;
    if (!isRecord(envelope) || envelope.version !== 2) return { status: "invalid" };
    if (typeof envelope.savedAt !== "number" || typeof envelope.expiresAt !== "number") return { status: "invalid" };
    if (envelope.expiresAt <= now) return { status: "expired" };
    const profile = sanitizeProfile(envelope.profile);
    if (!profile) return { status: "invalid" };
    return { status: "restored", profile, savedAt: envelope.savedAt, expiresAt: envelope.expiresAt };
  } catch {
    return { status: "invalid" };
  }
}
