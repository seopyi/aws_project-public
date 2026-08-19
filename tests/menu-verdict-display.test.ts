import assert from "node:assert/strict";
import test from "node:test";
import { compactMenuReason } from "@/lib/menu-verdict-display";
import type { Profile } from "@/lib/types";

const profile: Pick<Profile, "allergies" | "foodAllergens" | "iuisAllergens" | "diets"> = {
  allergies: ["squid"], foodAllergens: [], iuisAllergens: [], diets: ["vegetarian"],
};

test("피해야 하는 재료를 영문명 없이 짧게 표시한다", () => {
  assert.equal(compactMenuReason({
    verdict: "avoid",
    reasons: ["새우 (Shrimp)", "오징어 (Squid)"],
    ingredients: [
      { name: "새우", nameEn: "Shrimp", violates: ["vegetarian"] },
      { name: "오징어", nameEn: "Squid", allergens: ["squid"], violates: ["vegetarian"] },
    ],
  }, profile), "오징어 포함");
});

test("안전 또는 확인 필요 판정에는 보조 이유를 붙이지 않는다", () => {
  assert.equal(compactMenuReason({ verdict: "ask", reasons: ["아직 매장 검증 전이에요"], ingredients: [] }, profile), null);
});

test("기존 저장 데이터의 전문 단백질 충돌도 쉬운 말로 바꾼다", () => {
  const emptyProfile = { allergies: [], foodAllergens: [], iuisAllergens: [], diets: [] };
  assert.equal(compactMenuReason({ verdict: "avoid", reasons: ["선택한 상세 단백질: Gly m 1"], ingredients: [] }, emptyProfile), "선택한 알레르기와 충돌");
});

test("알레르기 충돌이 없고 채식 재료만 있으면 식이 조건을 이유로 표시한다", () => {
  assert.equal(compactMenuReason({
    verdict: "avoid",
    reasons: ["김치 (Kimchi)"],
    ingredients: [{ name: "김치", nameEn: "Kimchi", violates: ["vegetarian"] }],
  }, profile), "채식 조건과 충돌");
});
