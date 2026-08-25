import assert from "node:assert/strict";
import test from "node:test";
import {
  allergenIdsFromText,
  c002MaterialAllergens,
  menuGenIngredientAllergens,
  normalizeReferenceName,
  referenceNamesOverlap,
} from "@/lib/allergen-reference";

test("공공 원본의 재료명을 같은 조회 키로 정규화한다", () => {
  assert.equal(normalizeReferenceName(" 양조 간장(국산) "), "양조간장국산");
  assert.equal(referenceNamesOverlap("간장", "양조간장"), true);
  assert.equal(referenceNamesOverlap("우유", "오징어"), false);
});

test("메뉴젠 알레르기 코드와 명칭을 식약처 19종 ID로 변환한다", () => {
  assert.deepEqual(
    new Set(menuGenIngredientAllergens({ name: "간장", allergenInfo: "5, 6" })),
    new Set(["soy", "wheat"]),
  );
  assert.deepEqual(allergenIdsFromText("난황액(계란)"), ["egg"]);
});

test("C002 원재료 사례에서는 제품명이 아니라 원재료명의 알레르겐만 추출한다", () => {
  assert.deepEqual(c002MaterialAllergens({
    PRDLST_REPORT_NO: "test-1",
    PRDLST_NM: "크림맛 과자",
    RAWMTRL_NM: "탈지대두, 소맥(밀)",
  }), ["soy", "wheat"]);
});
