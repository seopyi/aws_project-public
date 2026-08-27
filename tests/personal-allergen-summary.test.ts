import assert from "node:assert/strict";
import test from "node:test";
import { summarizePersonalAllergenRisk } from "@/lib/personal-allergen-summary";
import { evidenceAssessment } from "@/lib/evidence-policy";
import { UI_DICTIONARIES } from "@/lib/i18n";
import type { Ingredient, JudgedMenu, Profile } from "@/lib/types";

const emptyProfile: Profile = {
  language: "ko",
  allergies: [],
  foodAllergens: [],
  diets: [],
  accessibilityMode: false,
};

function menu(verdict: JudgedMenu["verdict"], ingredients: Ingredient[] = []): JudgedMenu {
  return {
    id: "test-menu",
    storeId: "test-store",
    name: "테스트 메뉴",
    nameEn: "Test menu",
    price: 10000,
    category: "한식",
    description: "",
    emoji: "🍲",
    spiceLevel: 0,
    ingredients,
    crossContact: [],
    verifiedAt: verdict === "safe" ? "2026-08-19T00:00:00.000Z" : undefined,
    verdict,
    reasons: [],
    evidence: evidenceAssessment(verdict === "safe" ? "restaurant-verified" : "unknown"),
  };
}

const soySauce: Ingredient = {
  name: "간장",
  nameEn: "Soy sauce",
  allergens: ["soy"],
  allergenSource: "rda-menugen",
  allergenSourceDetail: "농진청 메뉴젠 표준 재료 간장",
  allergenEvidence: [{ source: "rda-menugen", allergens: ["soy"], detail: "농진청 메뉴젠 표준 재료 간장" }],
};

const guessedCream: Ingredient = {
  name: "생크림",
  nameEn: "Fresh cream",
  allergenSource: "ai-estimate",
  unverifiedAllergens: ["milk"],
};

test("확인된 알레르겐이 겹치면 avoid 톤과 겹친 개수를 돌려준다", () => {
  const result = summarizePersonalAllergenRisk(menu("avoid", [soySauce]), { ...emptyProfile, allergies: ["soy"] });
  assert.equal(result.tone, "avoid");
  assert.equal(result.titleKey, "personal.avoid.title");
  assert.equal(result.params.count, 1);
  assert.deepEqual(result.matches.map((item) => item.allergen), ["soy"]);
  assert.equal(result.matches[0].verified, true);
  assert.equal(result.matches[0].ingredients[0].name, "간장");
});

test("AI만 주장한 알레르겐은 확인 필요로 표시하고 avoid로 올리지 않는다", () => {
  const result = summarizePersonalAllergenRisk(menu("ask", [guessedCream]), { ...emptyProfile, allergies: ["milk"] });
  assert.equal(result.tone, "ask");
  assert.equal(result.titleKey, "personal.askUnverified.title");
  assert.equal(result.matches[0].verified, false);
});

/**
 * 예전에는 이 패널이 별도 엔진으로 톤을 직접 계산해서, 매장이 확인한 safe 메뉴에도
 * 근거만으로 avoid를 띄울 수 있었다. 톤은 이제 언제나 판정에서만 나온다.
 */
test("판정이 safe면 성분 근거가 있어도 패널 톤은 safe를 유지한다", () => {
  const result = summarizePersonalAllergenRisk(menu("safe", [soySauce]), { ...emptyProfile, allergies: ["soy"] });
  assert.equal(result.tone, "safe");
  assert.equal(result.titleKey, "personal.safe.title");
});

test("선택하지 않은 알레르겐은 참고 목록으로만 분리한다", () => {
  const result = summarizePersonalAllergenRisk(menu("safe", [soySauce]), { ...emptyProfile, allergies: ["peanut"] });
  assert.equal(result.matches.length, 0);
  assert.deepEqual(result.reference.map((item) => item.allergen), ["soy"]);
});

test("알레르기를 설정하지 않은 사용자는 다른 문구를 받는다", () => {
  assert.equal(summarizePersonalAllergenRisk(menu("safe"), emptyProfile).titleKey, "personal.safeNoProfile.title");
  assert.equal(summarizePersonalAllergenRisk(menu("ask"), emptyProfile).titleKey, "personal.askNoProfile.title");
});

test("알레르겐 충돌 없이 avoid면 식단 조건 문구를 쓴다", () => {
  const result = summarizePersonalAllergenRisk(menu("avoid"), { ...emptyProfile, diets: ["vegan"] });
  assert.equal(result.tone, "avoid");
  assert.equal(result.titleKey, "personal.avoidDiet.title");
});

test("요약은 완성된 문장이 아니라 사전에 있는 번역 키만 돌려준다", () => {
  for (const verdict of ["safe", "ask", "avoid"] as const) {
    const result = summarizePersonalAllergenRisk(menu(verdict, [soySauce]), { ...emptyProfile, allergies: ["soy"] });
    assert.ok(result.titleKey in UI_DICTIONARIES.ko, `${result.titleKey} 없음`);
    assert.ok(result.descriptionKey in UI_DICTIONARIES.ko, `${result.descriptionKey} 없음`);
  }
});

test("알레르겐 이름은 앱 언어를 따른다", () => {
  const korean = summarizePersonalAllergenRisk(menu("avoid", [soySauce]), { ...emptyProfile, allergies: ["soy"] });
  const english = summarizePersonalAllergenRisk(menu("avoid", [soySauce]), { ...emptyProfile, language: "en", allergies: ["soy"] });
  assert.equal(korean.params.allergens, "대두");
  assert.equal(english.params.allergens, "Soybean");
});
