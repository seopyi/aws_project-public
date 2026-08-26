import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TRIP_DAYS,
  MAX_TRIP_DAYS,
  MIN_TRIP_DAYS,
  normalizeTripDays,
  profileTtlMs,
  readStoredProfile,
  serializeStoredProfile,
} from "@/lib/profile-storage";
import type { Profile } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

const profile: Profile = {
  language: "ko",
  allergies: ["egg"],
  diets: ["vegetarian"],
  accessibilityMode: true,
};

/** 복원된 프로필에는 정규화된 보관 기간이 항상 채워진다. */
const restoredShape: Profile = { ...profile, foodAllergens: [], tripDays: DEFAULT_TRIP_DAYS };

test("여행 기간을 정하지 않으면 기본 보관 일수 뒤 만료되는 형식으로 저장하고 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const stored = serializeStoredProfile(profile, now);
  assert.equal(stored.expiresAt, now + DEFAULT_TRIP_DAYS * DAY_MS);

  const restored = readStoredProfile(stored.raw, stored.expiresAt - 1);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.deepEqual(restored.profile, restoredShape);
});

test("사용자가 정한 여행 기간만큼 보관한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const trip: Profile = { ...profile, tripDays: 14 };
  const stored = serializeStoredProfile(trip, now);
  assert.equal(stored.expiresAt, now + 14 * DAY_MS);

  const restored = readStoredProfile(stored.raw, now + 13 * DAY_MS);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.equal(restored.profile.tripDays, 14);
});

test("보관 일수는 허용 범위로 잘라 쓰고, 값이 없거나 이상하면 기본값을 쓴다", () => {
  assert.equal(normalizeTripDays(undefined), DEFAULT_TRIP_DAYS);
  assert.equal(normalizeTripDays("14"), DEFAULT_TRIP_DAYS);
  assert.equal(normalizeTripDays(Number.NaN), DEFAULT_TRIP_DAYS);
  assert.equal(normalizeTripDays(0), MIN_TRIP_DAYS);
  assert.equal(normalizeTripDays(-3), MIN_TRIP_DAYS);
  assert.equal(normalizeTripDays(9999), MAX_TRIP_DAYS);
  assert.equal(normalizeTripDays(10.4), 10);
  assert.equal(profileTtlMs({ ...profile, tripDays: 9999 }), MAX_TRIP_DAYS * DAY_MS);
});

test("정한 여행 기간이 지난 프로필은 복원하지 않는다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const stored = serializeStoredProfile({ ...profile, tripDays: 3 }, now);
  assert.deepEqual(readStoredProfile(stored.raw, stored.expiresAt), { status: "expired" });
});

test("깨진 저장 데이터는 프로필로 사용하지 않는다", () => {
  assert.deepEqual(readStoredProfile("{not-json"), { status: "invalid" });
});

test("이전 중증도 값은 새 프로필에서 제거한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const severe = { ...profile, severity: "severe" } as Profile & { severity: string };
  const restored = readStoredProfile(serializeStoredProfile(severe, now).raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.ok(!("severity" in restored.profile));
});

test("영어·일본어·중국어 언어 설정을 저장하고 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  for (const language of ["en", "ja", "zh"] as const) {
    const restored = readStoredProfile(serializeStoredProfile({ ...profile, language }, now).raw, now);
    assert.equal(restored.status, "restored");
    if (restored.status === "restored") assert.equal(restored.profile.language, language);
  }
});

test("알 수 없는 중증도 값도 새 프로필에서 제거한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const raw = JSON.stringify({ version: 2, savedAt: now, expiresAt: now + DAY_MS, profile: { ...profile, severity: "치명적" } });
  const restored = readStoredProfile(raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.ok(!("severity" in restored.profile));
});

test("지원 범위에서 제외한 할랄 조건은 기존 저장 프로필에서도 제거한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const raw = JSON.stringify({
    version: 2,
    savedAt: now,
    expiresAt: now + DAY_MS,
    profile: { ...profile, diets: ["halal", "vegetarian"] },
  });
  const restored = readStoredProfile(raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.deepEqual(restored.profile.diets, ["vegetarian"]);
});

test("잣 식품 선택을 저장하고 공식 분류도 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const detailed: Profile = {
    ...profile,
    allergies: [],
    foodAllergens: ["pine-nut"],
  };
  const restored = readStoredProfile(serializeStoredProfile(detailed, now).raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") {
    assert.deepEqual(restored.profile.foodAllergens, ["pine-nut"]);
    assert.ok(restored.profile.allergies.includes("pine-nut"));
  }
});

test("전문 단백질명과 생화학명은 프로필 저장값에서 제외한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const legacyShapedProfile = {
    ...profile,
    foodAllergens: ["pine-nut"],
    foodProteins: [{ sourceId: "pine-nut", name: "Pin k 2", biochemicalName: "2S albumin" }],
    iuisAllergens: [{ allergen: "egg", name: "Gal d 1", biochemicalName: "Ovomucoid" }],
  } as Profile;

  const stored = serializeStoredProfile(legacyShapedProfile, now);
  assert.doesNotMatch(stored.raw, /Pin k 2|2S albumin|Gal d 1|Ovomucoid|foodProteins|iuisAllergens/);
  const restored = readStoredProfile(stored.raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.deepEqual(restored.profile.foodAllergens, ["pine-nut"]);
});

test("전문 상세가 포함된 v1 장기 저장값은 새 프로필로 복원하지 않는다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const raw = JSON.stringify({ version: 1, savedAt: now, expiresAt: now + DAY_MS, profile });
  assert.deepEqual(readStoredProfile(raw, now), { status: "invalid" });
});

test("치즈처럼 세분화한 주요 재료도 저장하고 우유 부모 분류를 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const detailed: Profile = { ...profile, allergies: [], foodAllergens: ["cheese"] };
  const restored = readStoredProfile(serializeStoredProfile(detailed, now).raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") {
    assert.deepEqual(restored.profile.foodAllergens, ["cheese"]);
    assert.ok(restored.profile.allergies.includes("milk"));
  }
});
