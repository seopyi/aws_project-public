import assert from "node:assert/strict";
import test from "node:test";
import { compactMenuReason } from "@/lib/menu-verdict-display";
import type { Profile } from "@/lib/types";

const profile: Pick<Profile, "allergies" | "foodAllergens" | "diets"> = {
  allergies: ["squid"], foodAllergens: [], diets: ["vegetarian"],
};

test("피해야 하는 재료를 영문명 없이 짧게 표시한다", () => {
  assert.deepEqual(compactMenuReason({
    verdict: "avoid",
    reasons: [
      { code: "ingredient-conflict", ingredient: "새우", ingredientEn: "Shrimp" },
      { code: "ingredient-conflict", ingredient: "오징어", ingredientEn: "Squid" },
    ],
    ingredients: [
      { name: "새우", nameEn: "Shrimp", violates: ["vegetarian"] },
      { name: "오징어", nameEn: "Squid", allergens: ["squid"], violates: ["vegetarian"] },
    ],
  }, profile, "ko"), { key: "results.reason.ingredient", params: { name: "오징어" } });
});

test("한국어가 아닌 앱 언어에서는 재료의 영문 표기를 쓴다", () => {
  assert.deepEqual(compactMenuReason({
    verdict: "avoid",
    reasons: [{ code: "ingredient-conflict", ingredient: "오징어", ingredientEn: "Squid" }],
    ingredients: [{ name: "오징어", nameEn: "Squid", allergens: ["squid"] }],
  }, profile, "en"), { key: "results.reason.ingredient", params: { name: "Squid" } });
});

test("안전 또는 확인 필요 판정에는 보조 이유를 붙이지 않는다", () => {
  assert.equal(compactMenuReason({ verdict: "ask", reasons: [{ code: "not-verified-yet" }], ingredients: [] }, profile, "ko"), null);
});

test("재료 목록이 비어 있어도 판정이 남긴 근거 코드로 문구를 만든다", () => {
  const emptyProfile = { allergies: [], foodAllergens: [], diets: [] };
  assert.deepEqual(
    compactMenuReason({ verdict: "avoid", reasons: [{ code: "food-allergen-conflict", foods: ["almond"] }], ingredients: [] }, emptyProfile, "ko"),
    { key: "results.reason.ingredient", params: { name: "아몬드" } },
  );
});

test("알레르기 충돌이 없고 채식 재료만 있으면 식이 조건을 이유로 표시한다", () => {
  assert.deepEqual(compactMenuReason({
    verdict: "avoid",
    reasons: [{ code: "ingredient-conflict", ingredient: "김치", ingredientEn: "Kimchi" }],
    ingredients: [{ name: "김치", nameEn: "Kimchi", violates: ["vegetarian"] }],
  }, profile, "ko"), { key: "results.reason.diet.vegetarian" });
});
