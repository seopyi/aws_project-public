import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Allergen, Diet, Profile, SelectedFoodProtein, SelectedIuisAllergen } from "@/lib/types";

export const PROFILE_STORAGE_KEY = "eatsafe.profile.v1";
export const PROFILE_STORAGE_TTL_MS = 4 * 24 * 60 * 60 * 1000;

interface StoredProfileEnvelope {
  version: 1;
  savedAt: number;
  expiresAt: number;
  profile: Profile;
}

export type StoredProfileResult =
  | { status: "empty" | "expired" | "invalid" }
  | { status: "restored"; profile: Profile; savedAt: number; expiresAt: number };

const allergenIds = new Set<Allergen>(ALLERGEN_TAXONOMY.map((item) => item.id));
const dietIds = new Set<Diet>(["halal", "vegetarian", "vegan", "no-pork", "no-beef"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function sanitizeProfile(value: unknown): Profile | null {
  if (!isRecord(value) || !Array.isArray(value.allergies) || !Array.isArray(value.diets)) return null;
  if (value.language !== "ko" && value.language !== "en") return null;
  if (typeof value.accessibilityMode !== "boolean") return null;

  const allergies = [...new Set(value.allergies.filter((item): item is Allergen => typeof item === "string" && allergenIds.has(item as Allergen)))];
  const diets = [...new Set(value.diets.filter((item): item is Diet => typeof item === "string" && dietIds.has(item as Diet)))];
  const iuisAllergens: SelectedIuisAllergen[] = Array.isArray(value.iuisAllergens)
    ? value.iuisAllergens.flatMap((item) => {
        if (!isRecord(item) || typeof item.allergen !== "string" || !allergenIds.has(item.allergen as Allergen)) return [];
        if (typeof item.name !== "string" || item.name.trim() === "") return [];
        if (typeof item.biochemicalName !== "string" || item.biochemicalName.trim() === "") return [];
        return [{
          allergen: item.allergen as Allergen,
          name: item.name.trim(),
          biochemicalName: item.biochemicalName.trim(),
          isoName: typeof item.isoName === "string" && item.isoName.trim() ? item.isoName.trim() : undefined,
          sourceSpecies: typeof item.sourceSpecies === "string" && item.sourceSpecies.trim() ? item.sourceSpecies.trim() : undefined,
        }];
      })
    : [];
  const foodAllergens = Array.isArray(value.foodAllergens)
    ? [...new Set(value.foodAllergens.filter((item): item is string => typeof item === "string" && FOOD_ALLERGEN_BY_ID.has(item)))]
    : [];
  const foodProteins: SelectedFoodProtein[] = Array.isArray(value.foodProteins)
    ? value.foodProteins.flatMap((item) => {
        if (!isRecord(item) || typeof item.sourceId !== "string" || !FOOD_ALLERGEN_BY_ID.has(item.sourceId)) return [];
        if (typeof item.name !== "string" || !item.name.trim() || typeof item.biochemicalName !== "string" || !item.biochemicalName.trim()) return [];
        return [{
          sourceId: item.sourceId,
          name: item.name.trim(),
          biochemicalName: item.biochemicalName.trim(),
          isoName: typeof item.isoName === "string" && item.isoName.trim() ? item.isoName.trim() : undefined,
          sourceSpecies: typeof item.sourceSpecies === "string" && item.sourceSpecies.trim() ? item.sourceSpecies.trim() : undefined,
        }];
      })
    : [];

  for (const detail of foodProteins) if (!foodAllergens.includes(detail.sourceId)) foodAllergens.push(detail.sourceId);
  for (const sourceId of foodAllergens) {
    const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
    if (official && !allergies.includes(official)) allergies.push(official);
  }

  for (const detail of iuisAllergens) {
    if (!allergies.includes(detail.allergen)) allergies.push(detail.allergen);
  }

  return {
    language: value.language,
    allergies,
    ...(Array.isArray(value.foodAllergens) || Array.isArray(value.foodProteins) ? { foodAllergens, foodProteins } : {}),
    iuisAllergens,
    diets,
    accessibilityMode: value.accessibilityMode,
  };
}

export function serializeStoredProfile(profile: Profile, now = Date.now()): { raw: string; expiresAt: number } {
  const expiresAt = now + PROFILE_STORAGE_TTL_MS;
  const envelope: StoredProfileEnvelope = { version: 1, savedAt: now, expiresAt, profile };
  return { raw: JSON.stringify(envelope), expiresAt };
}

export function readStoredProfile(raw: string | null, now = Date.now()): StoredProfileResult {
  if (!raw) return { status: "empty" };

  try {
    const envelope = JSON.parse(raw) as unknown;
    if (!isRecord(envelope) || envelope.version !== 1) return { status: "invalid" };
    if (typeof envelope.savedAt !== "number" || typeof envelope.expiresAt !== "number") return { status: "invalid" };
    if (envelope.expiresAt <= now) return { status: "expired" };
    const profile = sanitizeProfile(envelope.profile);
    if (!profile) return { status: "invalid" };
    return { status: "restored", profile, savedAt: envelope.savedAt, expiresAt: envelope.expiresAt };
  } catch {
    return { status: "invalid" };
  }
}
