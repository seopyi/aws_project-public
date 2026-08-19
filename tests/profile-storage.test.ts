import assert from "node:assert/strict";
import test from "node:test";
import {
  PROFILE_STORAGE_TTL_MS,
  readStoredProfile,
  serializeStoredProfile,
} from "@/lib/profile-storage";
import type { Profile } from "@/lib/types";

const profile: Profile = {
  language: "ko",
  allergies: ["egg"],
  iuisAllergens: [{ allergen: "egg", name: "Gal d 1", biochemicalName: "Ovomucoid", isoName: "Gal d 1.0101", sourceSpecies: "Gallus domesticus (G. gallus)" }],
  diets: ["vegetarian"],
  accessibilityMode: true,
};

test("프로필을 정확히 4일 뒤 만료되는 형식으로 저장하고 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const stored = serializeStoredProfile(profile, now);
  assert.equal(stored.expiresAt, now + PROFILE_STORAGE_TTL_MS);

  const restored = readStoredProfile(stored.raw, now + PROFILE_STORAGE_TTL_MS - 1);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.deepEqual(restored.profile, profile);
});

test("4일이 지난 프로필은 복원하지 않는다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const stored = serializeStoredProfile(profile, now);
  assert.deepEqual(readStoredProfile(stored.raw, stored.expiresAt), { status: "expired" });
});

test("깨진 저장 데이터는 프로필로 사용하지 않는다", () => {
  assert.deepEqual(readStoredProfile("{not-json"), { status: "invalid" });
});

test("WHO/IUIS 상세가 저장돼 있으면 부모 식품군도 안전하게 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const raw = JSON.stringify({
    version: 1,
    savedAt: now,
    expiresAt: now + PROFILE_STORAGE_TTL_MS,
    profile: { ...profile, allergies: [] },
  });
  const restored = readStoredProfile(raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") assert.deepEqual(restored.profile.allergies, ["egg"]);
});

test("잣 식품 선택과 세부 단백질을 4일 저장하고 공식 19종 보호도 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const detailed: Profile = {
    ...profile,
    allergies: [],
    foodAllergens: ["pine-nut"],
    foodProteins: [{ sourceId: "pine-nut", name: "Pin k 2", biochemicalName: "2S albumin", sourceSpecies: "Pinus koraiensis" }],
  };
  const restored = readStoredProfile(serializeStoredProfile(detailed, now).raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") {
    assert.deepEqual(restored.profile.foodAllergens, ["pine-nut"]);
    assert.equal(restored.profile.foodProteins?.[0].name, "Pin k 2");
    assert.ok(restored.profile.allergies.includes("pine-nut"));
  }
});

test("치즈처럼 세분화한 주요 재료도 저장하고 우유 부모 분류를 복원한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  const detailed: Profile = { ...profile, allergies: [], foodAllergens: ["cheese"], foodProteins: [] };
  const restored = readStoredProfile(serializeStoredProfile(detailed, now).raw, now);
  assert.equal(restored.status, "restored");
  if (restored.status === "restored") {
    assert.deepEqual(restored.profile.foodAllergens, ["cheese"]);
    assert.ok(restored.profile.allergies.includes("milk"));
  }
});
