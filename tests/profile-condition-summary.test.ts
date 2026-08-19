import assert from "node:assert/strict";
import test from "node:test";
import { summarizeProfileConditions } from "@/lib/profile-condition-summary";
import type { Profile } from "@/lib/types";

const emptyProfile: Profile = {
  language: "ko",
  allergies: [],
  foodAllergens: [],
  foodProteins: [],
  iuisAllergens: [],
  diets: [],
  accessibilityMode: false,
};

test("결과 화면용 내 조건을 짧은 한국어 식품명과 식이 조건으로 요약한다", () => {
  const summary = summarizeProfileConditions({
    ...emptyProfile,
    allergies: ["pine-nut", "milk"],
    foodAllergens: ["pine-nut"],
    diets: ["vegetarian", "no-pork"],
  });

  assert.deepEqual(summary.allergies, ["잣", "우유"]);
  assert.deepEqual(summary.diets, ["채식", "돼지고기 제외"]);
});

test("선택 조건이 없으면 결과 화면에서 없음 상태를 구분할 수 있다", () => {
  assert.deepEqual(summarizeProfileConditions(emptyProfile), { allergies: [], diets: [] });
});
