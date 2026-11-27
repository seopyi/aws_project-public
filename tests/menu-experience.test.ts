import assert from "node:assert/strict";
import test from "node:test";
import { seedMenus } from "@/data/seed";
import { buildStaffCommunication, localized, menuComparison, menuCultureGuide, menuSourceLabel, visibleStaffQuestions } from "@/lib/menu-experience";
import type { Profile } from "@/lib/types";

const emptyProfile: Profile = { language: "en", allergies: [], foodAllergens: [], diets: [], accessibilityMode: false };

test("표본 메뉴는 음식별 문화 가이드와 출처를 제공한다", () => {
  const bibimbap = seedMenus.find((menu) => menu.id === "bibimbap");
  assert.ok(bibimbap);
  const guide = menuCultureGuide(bibimbap);
  assert.match(localized(guide.howToEat[0], "en"), /gochujang/i);
  assert.equal(menuSourceLabel(bibimbap), "관광지역 표본 데모 DB");
});

test("문화 정보가 없는 실메뉴도 카테고리 기반 한입 가이드로 폴백한다", () => {
  const fallback = menuCultureGuide({
    id: "unknown",
    storeId: "test",
    name: "오늘의 메뉴",
    nameEn: "Today's Menu",
    price: 0,
    category: "메뉴",
    description: "",
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: [],
    crossContact: [],
  });
  assert.match(fallback.taste.en, /seasoning/i);
  assert.match(fallback.howToEat[0].en, /side dishes/i);
  assert.doesNotMatch(fallback.similarTo.ko, /정보가 아직 없어요/);
});

test("미등록 국물 메뉴는 국물 카테고리에 맞는 먹는 법을 제공한다", () => {
  const guide = menuCultureGuide({
    id: "unknown-soup", storeId: "test", name: "오늘의 해장국", nameEn: "House Hangover Soup",
    price: 0, category: "국", description: "", emoji: "🍲", spiceLevel: 0, ingredients: [], crossContact: [],
  });
  assert.match(guide.taste.en, /broth/i);
  assert.match(guide.howToEat[0].en, /rice/i);
});

test("직원 질문 카드는 알레르기 포함 여부를 먼저 묻고 예일 때만 제외 조리 질문을 연다", () => {
  const tteokbokki = seedMenus.find((menu) => menu.id === "tteokbokki");
  assert.ok(tteokbokki);
  const card = buildStaffCommunication(tteokbokki, {
    ...emptyProfile,
    allergies: ["wheat"],
    diets: ["vegetarian"],
  });
  assert.match(card.conditionKo, /밀/);
  assert.match(card.conditionEn, /Wheat/);
  assert.match(card.questionsKo[0], /재료·육수·소스에 밀이 들어가나요/);
  assert.match(card.questionsKo[1], /밀 없이 조리/);
  assert.deepEqual(card.questions[1].revealWhen, { questionId: card.questions[0].id, answer: "yes" });
  assert.equal(card.questionsKo.length, 2);
  assert.ok(card.questionsKo.every((question) => !question.includes("어묵") && !question.includes("조리도구")));
  assert.deepEqual(visibleStaffQuestions(card.questions, {}).map((question) => question.id), [card.questions[0].id]);
  assert.deepEqual(visibleStaffQuestions(card.questions, { [card.questions[0].id]: "yes" }).map((question) => question.id), card.questions.map((question) => question.id));
  assert.deepEqual(visibleStaffQuestions(card.questions, { [card.questions[0].id]: "no" }).map((question) => question.id), [card.questions[0].id]);
  assert.deepEqual(visibleStaffQuestions(card.questions, { [card.questions[0].id]: "unsure" }).map((question) => question.id), [card.questions[0].id]);
  assert.ok(card.questionsEn.every((question) => !question.includes("dietary")));
  assert.ok(card.questions.every((question) => !question.id.includes("diet")));
});

test("조건 미설정 시 안전 판정 대신 주요 재료 확인 질문을 만든다", () => {
  const bulgogi = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(bulgogi);
  const card = buildStaffCommunication(bulgogi, emptyProfile);
  assert.match(card.conditionEn, /not selected/i);
  assert.match(card.questionsEn[0], /main ingredients/i);
});

test("앱 언어에 따라 미국·일본·중국에서 익숙한 음식 비교를 선택한다", () => {
  const bulgogi = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(bulgogi);
  const guide = menuCultureGuide(bulgogi);
  assert.match(menuComparison(guide, "en"), /barbecue beef/i);
  assert.match(menuComparison(guide, "ja"), /牛丼/);
  assert.match(menuComparison(guide, "zh"), /烤牛肉/);
});

test("직원용 한국어 질문과 여행자용 일본어·중국어 뜻을 함께 만든다", () => {
  const tteokbokki = seedMenus.find((menu) => menu.id === "tteokbokki");
  assert.ok(tteokbokki);
  const card = buildStaffCommunication(tteokbokki, { ...emptyProfile, allergies: ["wheat"] });
  assert.ok(card.questionsJa[0].includes("小麦") && card.questionsJa[0].includes("入っていますか"));
  assert.ok(card.questionsKo.some((question) => question.includes("밀 없이 조리")));
  assert.ok(card.questionsJa.some((question) => question.includes("小麦なし")));
  assert.ok(card.questionsZh.some((question) => question.includes("不使用小麦")));
  assert.equal(card.questionsKo.length, card.questionsJa.length);
  assert.equal(card.questionsKo.length, card.questionsZh.length);
});
