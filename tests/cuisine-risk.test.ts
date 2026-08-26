import assert from "node:assert/strict";
import test from "node:test";
import { CHAIN_ALLERGEN_RECORDS, CUISINE_RISK_RULES } from "@/data/cuisine-risk";
import { RISK_LEVEL_META, assessPlaceRisk, parseKakaoCategory, riskSummaryKo } from "@/lib/cuisine-risk";
import { UI_DICTIONARIES } from "@/lib/i18n";
import { buildPlaceCommunication } from "@/lib/menu-experience";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { Profile } from "@/lib/types";

function place(categoryName: string, placeName = "테스트 식당"): KakaoPlace {
  return {
    id: "159703437",
    placeName,
    categoryName,
    phone: "",
    addressName: "서울 강남구",
    roadAddressName: "서울 강남구 테헤란로 1",
    longitude: 127.027621,
    latitude: 37.497942,
    placeUrl: "https://place.map.kakao.com/159703437",
    distanceMeters: 120,
  };
}

const emptyProfile: Profile = { language: "ko", allergies: [], diets: [], accessibilityMode: false };

test("카카오 카테고리에서 음식 종류와 체인 브랜드를 분리한다", () => {
  const bakery = parseKakaoCategory("음식점 > 간식 > 제과,베이커리 > 아티제");
  assert.equal(bakery.brand, "아티제");
  assert.equal(bakery.cuisineDetail, "제과,베이커리");

  const gukbap = parseKakaoCategory("음식점 > 한식 > 국밥");
  assert.equal(gukbap.brand, undefined);
  assert.equal(gukbap.cuisineGroup, "한식");
  assert.equal(gukbap.cuisineDetail, "국밥");
});

test("가장 구체적인 카테고리 칸의 규칙을 적용한다", () => {
  const assessment = assessPlaceRisk(place("음식점 > 한식 > 국밥"), emptyProfile);
  assert.equal(assessment.rule?.id, "gukbap");
});

test("어떤 카테고리도 안전 등급을 만들지 않는다", () => {
  const levels = new Set<string>();
  for (const rule of CUISINE_RISK_RULES) {
    for (const keyword of rule.keywords) {
      levels.add(assessPlaceRisk(place(`음식점 > ${keyword}`), emptyProfile).level);
      levels.add(assessPlaceRisk(place(`음식점 > ${keyword}`), { ...emptyProfile, allergies: ["wheat", "milk", "egg"], diets: ["vegan"] }).level);
    }
  }
  for (const level of levels) assert.ok(level in RISK_LEVEL_META, `알 수 없는 등급: ${level}`);
  assert.ok(!levels.has("safe"));
});

test("식이 조건이 충돌하면 회피 권장까지 올린다", () => {
  const assessment = assessPlaceRisk(place("음식점 > 한식 > 돼지국밥"), { ...emptyProfile, diets: ["halal"] });
  assert.equal(assessment.level, "avoid-suggested");
  assert.deepEqual(assessment.conflictingDiets, ["halal"]);
});

test("확인 항목이 3개 이상이면 회피 권장, 1~2개면 확인 항목 많음이다", () => {
  const many = assessPlaceRisk(place("음식점 > 일식 > 돈까스"), { ...emptyProfile, allergies: ["wheat", "egg", "shrimp"] });
  assert.equal(many.level, "avoid-suggested");
  assert.ok(many.checkCount >= 3);

  const some = assessPlaceRisk(place("음식점 > 일식 > 돈까스"), { ...emptyProfile, allergies: ["wheat"] });
  assert.equal(some.level, "many-checks");
});

test("겹치는 항목이 없어도 안전이라고 말하지 않고 확인이 필요하다고만 한다", () => {
  const assessment = assessPlaceRisk(place("음식점 > 한식 > 국밥"), { ...emptyProfile, allergies: ["peach"] });
  assert.equal(assessment.level, "few-checks");
  assert.equal(assessment.checkCount, 0);
  assert.ok(assessment.disclaimerKo.includes("레시피를 확인한 결과가 아닙니다"));
  // 등급 이름과 설명은 화면 사전이 갖는다. 어떤 언어에서도 안전을 주장하지 않는지 함께 확인한다.
  for (const language of ["ko", "en", "ja", "zh"] as const) {
    for (const key of ["nearby.pin.official", "nearby.pin.check", "nearby.pin.allergen"] as const) {
      assert.doesNotMatch(UI_DICTIONARIES[language][key], /안전|安全|safe/i, `${language}.${key}는 안전을 주장할 수 없다`);
    }
  }
});

test("카테고리를 특정하지 못하면 규칙 없이 직원 확인만 안내한다", () => {
  const assessment = assessPlaceRisk(place("음식점 > 알 수 없는 분류"), { ...emptyProfile, allergies: ["milk"] });
  assert.equal(assessment.rule, undefined);
  assert.equal(assessment.checkCount, 0);
  assert.equal(assessment.level, "many-checks");
  assert.ok(riskSummaryKo(assessment).includes("직원 확인"));
});

test("성분표가 등록되지 않은 체인은 감지만 하고 알레르겐을 주장하지 않는다", () => {
  const assessment = assessPlaceRisk(place("음식점 > 간식 > 제과,베이커리 > 아티제"), emptyProfile);
  assert.equal(assessment.chain?.brand, "아티제");
  assert.equal(assessment.chain?.dataStatus, "needs-curation");
  assert.deepEqual(assessment.chain?.allergens, []);
});

test("성분표를 옮겨 적지 않은 체인 기록은 published가 아니다", () => {
  for (const record of CHAIN_ALLERGEN_RECORDS) {
    if (record.allergens.length === 0) assert.equal(record.dataStatus, "needs-curation", `${record.brand}는 성분 없이 published가 될 수 없다`);
    if (record.dataStatus === "published") assert.ok(record.dataAsOf, `${record.brand}는 기준일이 있어야 한다`);
  }
});

test("입장 전 질문 카드는 내 조건과 이 음식 종류의 대표 질문을 함께 담는다", () => {
  const target = place("음식점 > 한식 > 돼지국밥", "부산돼지국밥");
  const profile: Profile = { ...emptyProfile, allergies: ["wheat"], diets: ["no-pork"] };
  const card = buildPlaceCommunication(target, assessPlaceRisk(target, profile), profile);

  assert.ok(card.titleKo.includes("부산돼지국밥"));
  assert.ok(card.conditionKo.includes("밀"));
  assert.ok(card.questionsKo.some((question) => question.includes("육수")));
  assert.ok(card.questionsKo.some((question) => question.includes("밀")));
  assert.equal(card.questionsKo.length, card.questionsEn.length);
  assert.equal(card.questionsKo.length, card.questionsJa.length);
  assert.equal(card.questionsKo.length, card.questionsZh.length);
  assert.ok(card.questionsJa.some((question) => /小麦|豚肉/.test(question)));
  assert.ok(card.questionsZh.some((question) => /小麦|猪肉/.test(question)));
  assert.equal(card.questions.length, card.questionsKo.length);
  assert.ok(card.questions.every((question) => question.id.length > 0));
  assert.ok(card.questions.some((question) => question.responseMode === "open"));
  assert.ok(card.questions.some((question) => question.responseMode === "yes-no"));
  assert.ok(card.cautionKo.includes("안전하다고 답하지 말고"));
});

test("조건을 고르지 않은 사용자에게도 물어볼 질문을 만든다", () => {
  const target = place("음식점 > 일식 > 초밥");
  const card = buildPlaceCommunication(target, assessPlaceRisk(target, emptyProfile), emptyProfile);
  assert.ok(card.questionsKo.length > 0);
  assert.ok(card.conditionKo.includes("없습니다"));
});

test("카테고리 대표 질문은 데이터에 선언한 답변 형식을 유지한다", () => {
  const western = place("음식점 > 양식 > 파스타");
  const westernCard = buildPlaceCommunication(western, assessPlaceRisk(western, emptyProfile), emptyProfile);
  assert.equal(westernCard.questions.find((question) => question.id === "cuisine:western:signature")?.responseMode, "yes-no");

  const gukbap = place("음식점 > 한식 > 국밥");
  const gukbapCard = buildPlaceCommunication(gukbap, assessPlaceRisk(gukbap, emptyProfile), emptyProfile);
  assert.equal(gukbapCard.questions.find((question) => question.id === "cuisine:gukbap:signature")?.responseMode, "open");
});
