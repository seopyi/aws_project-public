export const CONSENT_STORAGE_KEY = "eatsafe.safety-consent.v1";
// 알레르기 전용 프로필로 약관 범위가 바뀌어 기존 동의를 한 번 다시 받는다.
export const CONSENT_VERSION = 6;

export interface ConsentPreferences {
  /** 촬영 식당 확인 또는 현재 위치 검색 때 좌표를 우리 서버와 카카오 장소 검색에 사용하는 선택 동의. */
  locationSharing: boolean;
}

export interface ConsentRecord extends ConsentPreferences {
  version: number;
  agreedAt: number;
  profileProcessing: true;
}

export type ConsentState = "pending" | "agreed" | "unavailable";

function parseConsent(raw: string | null): ConsentRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (parsed.version !== CONSENT_VERSION || parsed.profileProcessing !== true) return null;
    if (typeof parsed.agreedAt !== "number" || !Number.isFinite(parsed.agreedAt)) return null;
    if (typeof parsed.locationSharing !== "boolean") return null;
    return parsed as ConsentRecord;
  } catch {
    return null;
  }
}

export function readConsent(raw: string | null): ConsentState {
  return parseConsent(raw) ? "agreed" : "pending";
}

export function readConsentPreferences(raw: string | null): ConsentPreferences {
  return { locationSharing: parseConsent(raw)?.locationSharing ?? false };
}

export function serializeConsent(preferences: ConsentPreferences = { locationSharing: false }, now = Date.now()): string {
  const record: ConsentRecord = { version: CONSENT_VERSION, agreedAt: now, profileProcessing: true, locationSharing: preferences.locationSharing };
  return JSON.stringify(record);
}
