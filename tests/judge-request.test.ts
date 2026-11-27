import assert from "node:assert/strict";
import test from "node:test";
import { parseJudgeRequest } from "@/lib/judge-request";

const profile = { language: "ko", allergies: ["egg"], foodAllergens: [], diets: ["vegetarian"], accessibilityMode: false };
const menu = {
  id: "menu", storeId: "store", name: "비빔밥", nameEn: "Bibimbap", price: 10000,
  category: "밥", description: "", emoji: "🍚", spiceLevel: 1,
  ingredients: [{ name: "달걀", nameEn: "Egg", allergens: ["egg"], allergenSource: "taxonomy" }],
  crossContact: [],
};

test("판정 요청의 중첩 구조를 검사하고 제거된 식이 조건은 판정에 전달하지 않는다", () => {
  const parsed = parseJudgeRequest({ profile, menus: [menu] });
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.value.profile.diets, []);
});

test("이전 메뉴 데이터에 남은 식이 조건은 판정 입력에서 제거한다", () => {
  const parsed = parseJudgeRequest({
    profile,
    menus: [{
      ...menu,
      ingredients: [{ name: "돼지고기", nameEn: "Pork", violates: ["halal", "no-pork"] }],
    }],
  });

  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.value.menus[0].ingredients[0].violates, undefined);
});

test("필수 판정 입력이 없으면 전용 오류를 반환한다", () => {
  assert.deepEqual(parseJudgeRequest({ profile }), { ok: false, error: "JUDGE_INPUT_REQUIRED" });
});

test("잘못된 중첩 재료와 숫자는 요청 본문 오류로 거부한다", () => {
  assert.deepEqual(parseJudgeRequest({ profile, menus: [{ ...menu, price: Number.NaN }] }), { ok: false, error: "REQUEST_BODY_INVALID" });
  assert.deepEqual(parseJudgeRequest({ profile, menus: [{ ...menu, ingredients: [{ name: "달걀", nameEn: "Egg", allergens: ["not-supported"] }] }] }), { ok: false, error: "REQUEST_BODY_INVALID" });
});
