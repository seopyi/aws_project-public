import assert from "node:assert/strict";
import test from "node:test";
import { seedMenus } from "@/data/seed";
import { judgeMenu, judgeMenus } from "@/lib/judge";
import type { MenuItem, Profile } from "@/lib/types";

const emptyProfile: Profile = { language: "ko", allergies: [], foodAllergens: [], diets: [], accessibilityMode: false };

test("검증되지 않은 메뉴는 충돌이 없어도 safe가 아니다", () => {
  const unverified = seedMenus.find((menu) => menu.id === "doenjang-jjigae");
  assert.ok(unverified);
  assert.equal(judgeMenu(unverified, emptyProfile).verdict, "ask");
});

test("사진 OCR의 AI 추정 재료는 충돌 경고에 쓰되 안전 후보로 만들지 않는다", () => {
  const scanned: MenuItem = {
    id: "scan-ai-estimate", storeId: "scan:test", name: "해물파전", nameEn: "Seafood Pancake",
    price: 16000, category: "전", description: "", emoji: "🍽️", spiceLevel: 0, crossContact: [],
    ingredients: [{ name: "새우", nameEn: "Shrimp", allergens: ["shrimp"] }],
    provenance: { source: "ai-menu-scan", label: "현재 촬영한 메뉴판", dataAsOf: "2026-08-25", note: "일반 음식 추정" },
  };
  const result = judgeMenu(scanned, { ...emptyProfile, allergies: ["shrimp"] });
  assert.equal(result.evidence.level, "generic-dish-reference");
  assert.equal(result.evidence.capabilities.canCompareKnownConflicts, true);
  assert.equal(result.evidence.capabilities.canSuggestCandidate, false);
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.code === "ingredient-conflict" && reason.ingredient === "새우"));
});

test("검증된 메뉴이면서 프로필 충돌이 없을 때만 safe다", () => {
  const verified = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(verified);
  assert.equal(judgeMenu(verified, emptyProfile).verdict, "safe");
});

test("검증 여부보다 명시적 알레르기 충돌을 우선해 avoid로 판정한다", () => {
  const seafood = seedMenus.find((menu) => menu.id === "haemul-pajeon");
  assert.ok(seafood);
  const profile: Profile = { ...emptyProfile, allergies: ["shrimp"] };
  const result = judgeMenu(seafood, profile);
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.code === "ingredient-conflict" && reason.ingredient === "새우"));
});

test("종교·채식 조건도 재료 단위로 충돌을 계산한다", () => {
  const pork = seedMenus.find((menu) => menu.id === "kimchi-jjigae");
  assert.ok(pork);
  const profile: Profile = { ...emptyProfile, diets: ["halal"] };
  assert.equal(judgeMenu(pork, profile).verdict, "avoid");
});

test("결과는 safe, ask, avoid 순서로 정렬된다", () => {
  const custom: MenuItem[] = [seedMenus[3], seedMenus[1], seedMenus[2]];
  const profile: Profile = { ...emptyProfile, allergies: ["shrimp"] };
  assert.deepEqual(judgeMenus(custom, profile).map((menu) => menu.verdict), ["safe", "ask", "avoid"]);
});

test("공식 19종 밖의 세부 식품 정보가 없으면 검증 메뉴도 safe로 단정하지 않는다", () => {
  const verified = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(verified);
  const result = judgeMenu(verified, { ...emptyProfile, foodAllergens: ["almond"] });
  assert.equal(result.verdict, "ask");
  assert.deepEqual(result.reasons, [{ code: "extended-food-check-needed", foods: ["almond"] }]);
});

test("메뉴 재료에 세부 식품이 명시되면 정확한 식품명으로 충돌한다", () => {
  const menu: MenuItem = {
    id: "almond-salad", storeId: "test", name: "아몬드 샐러드", nameEn: "Almond Salad", price: 10000,
    category: "샐러드", description: "", emoji: "🥗", spiceLevel: 0, crossContact: [], verifiedAt: "2026-08-19T00:00:00.000Z",
    ingredients: [{ name: "아몬드", nameEn: "Almond", foodAllergens: ["almond"] }],
  };
  const result = judgeMenu(menu, { ...emptyProfile, foodAllergens: ["almond"] });
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.code === "ingredient-conflict" && reason.ingredient === "아몬드"));
  assert.ok(result.reasons.some((reason) => reason.code === "food-allergen-conflict" && reason.foods.includes("almond")));
});
