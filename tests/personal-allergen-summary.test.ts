import assert from "node:assert/strict";
import test from "node:test";
import { summarizePersonalAllergenRisk } from "@/lib/personal-allergen-summary";
import { evidenceAssessment } from "@/lib/evidence-policy";
import type { Allergen, AllergenFinding, JudgedMenu, Profile } from "@/lib/types";

const emptyProfile: Profile = {
  language: "ko",
  allergies: [],
  foodAllergens: [],
  diets: [],
  accessibilityMode: false,
};

function menu(verdict: JudgedMenu["verdict"]): JudgedMenu {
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
    ingredients: [],
    crossContact: [],
    verifiedAt: verdict === "safe" ? "2026-08-19T00:00:00.000Z" : undefined,
    verdict,
    reasons: [],
    evidence: evidenceAssessment(verdict === "safe" ? "restaurant-verified" : "unknown"),
  };
}

function finding(allergen: Allergen, labelKo: string): AllergenFinding {
  return {
    allergen,
    code: allergen === "soy" ? 5 : 11,
    labelKo,
    labelEn: allergen === "soy" ? "Soybean" : "Peanut",
    likelihood: "high",
    score: 0.98,
    evidence: [],
    standardDetails: [],
  };
}

test("알레르기 미설정의 검증 메뉴는 성분 근거가 있어도 개인 경고가 아니다", () => {
  const result = summarizePersonalAllergenRisk(menu("safe"), emptyProfile, [finding("soy", "대두")]);
  assert.equal(result.tone, "safe");
  assert.match(result.title, /안심하고/);
  assert.equal(result.matchingFindings.length, 0);
  assert.equal(result.referenceFindings.length, 1);
});

test("선택한 알레르기와 분석 결과가 겹칠 때만 개인 경고로 올린다", () => {
  const result = summarizePersonalAllergenRisk(menu("avoid"), { ...emptyProfile, allergies: ["soy"] }, [finding("soy", "대두")]);
  assert.equal(result.tone, "avoid");
  assert.match(result.title, /1개 겹쳐요/);
  assert.deepEqual(result.matchingFindings.map((item) => item.allergen), ["soy"]);
});

test("선택하지 않은 알레르겐은 원재료 참고로만 분리한다", () => {
  const result = summarizePersonalAllergenRisk(menu("safe"), { ...emptyProfile, allergies: ["peanut"] }, [finding("soy", "대두")]);
  assert.equal(result.tone, "safe");
  assert.match(result.title, /겹치는 항목이 없어요/);
  assert.equal(result.matchingFindings.length, 0);
  assert.equal(result.referenceFindings[0]?.allergen, "soy");
});

test("WHO 확장 식품 정보가 부족한 메뉴는 충돌이 없어도 확인 상태를 유지한다", () => {
  const result = summarizePersonalAllergenRisk(menu("ask"), { ...emptyProfile, foodAllergens: ["almond"] }, [finding("soy", "대두")]);
  assert.equal(result.tone, "ask");
  assert.match(result.description, /세부 식품 정보|매장 검증/);
});
