import assert from "node:assert/strict";
import test from "node:test";
import { matchKakaoPlacesToSeoulTourismRestaurants } from "@/lib/db/seoul-tourism-restaurant-repository";
import { isEligibleTourismRestaurantIdentity, rankSeoulTourismRestaurantCandidates } from "@/lib/seoul-tourism-restaurant-match";
import type { KakaoPlace } from "@/lib/restaurant-types";

function place(overrides: Partial<KakaoPlace> = {}): KakaoPlace {
  return {
    id: "kakao-1", placeName: "자매집", categoryName: "음식점 > 한식", phone: "",
    addressName: "서울 종로구", roadAddressName: "서울 종로구", longitude: 127, latitude: 37.5,
    placeUrl: "https://place.map.kakao.com/kakao-1", distanceMeters: 100,
    ...overrides,
  };
}

test("동명 식당도 카카오 주소의 구에서 유일하면 정확 연결한다", () => {
  const ranked = rankSeoulTourismRestaurantCandidates(place(), [
    { sourceRestaurantId: "jongno", nameKo: "자매집", regionKo: "종로구", menuCount: 4 },
    { sourceRestaurantId: "dobong", nameKo: "자매집", regionKo: "도봉구", menuCount: 17 },
  ]);
  assert.equal(ranked?.status, "exact");
  assert.equal(ranked?.candidates[0].sourceRestaurantId, "jongno");
  assert.deepEqual(ranked?.candidates[0].signals, ["name-exact", "district-match", "unique-name-district"]);
});

test("이름과 지역까지 같은 복수 후보는 자동 확정하지 않는다", () => {
  const ranked = rankSeoulTourismRestaurantCandidates(place(), [
    { sourceRestaurantId: "a", nameKo: "자매집", regionKo: "종로구", menuCount: 4 },
    { sourceRestaurantId: "b", nameKo: "자매집", regionKo: "종로구", menuCount: 8 },
  ]);
  assert.equal(ranked?.status, "ambiguous");
});

test("전체 데이터에서 충돌로 집계된 행은 관광 후보에서도 제외한다", () => {
  const collision = { sourceRestaurantId: "a", nameKo: "한마음식당", regionKo: "강남구", menuCount: 6, baseDistrictPeerCount: 2 };
  assert.equal(isEligibleTourismRestaurantIdentity(collision), false);
  assert.equal(rankSeoulTourismRestaurantCandidates(place({ placeName: "한마음식당", addressName: "서울 강남구", roadAddressName: "서울 강남구" }), [collision]), undefined);
});

test("카카오 주소와 자치구가 다른 관광 식당은 후보에서도 제외한다", () => {
  const ranked = rankSeoulTourismRestaurantCandidates(place({
    placeName: "한마음식당",
    addressName: "서울 강남구",
    roadAddressName: "서울 강남구 테헤란로",
  }), [
    { sourceRestaurantId: "gwangjin", nameKo: "한마음식당", regionKo: "광진구", menuCount: 6, baseDistrictPeerCount: 1 },
  ]);
  assert.equal(ranked, undefined);
});

test("식당명에 지점명이 붙은 카카오 결과는 이름+지점 정확 일치로 찾는다", () => {
  const ranked = rankSeoulTourismRestaurantCandidates(place({ placeName: "부촌육회 본점" }), [
    { sourceRestaurantId: "main", nameKo: "부촌육회", branchKo: "본점", regionKo: "종로구", menuCount: 8 },
  ]);
  assert.equal(ranked?.status, "exact");
  assert.equal(ranked?.candidates[0].score, 100);
});

test("설빙처럼 기본 상호가 2자여도 지점명과 자치구가 완전 일치하면 정확 연결한다", () => {
  const ranked = rankSeoulTourismRestaurantCandidates(place({
    placeName: "설빙 강남역점",
    addressName: "서울 강남구",
    roadAddressName: "서울 강남구 테헤란로",
  }), [
    { sourceRestaurantId: "109123", nameKo: "설빙", branchKo: "강남역점", regionKo: "강남구", menuCount: 93 },
    { sourceRestaurantId: "107591", nameKo: "설빙", branchKo: "교대역점", regionKo: "서초구", menuCount: 10 },
  ]);
  assert.equal(ranked?.status, "exact");
  assert.equal(ranked?.candidates[0].sourceRestaurantId, "109123");
});

test("실제 적재 DB에서는 종로구 자매집을 유일한 정확 연결로 반환한다", async (context) => {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) {
    context.skip("PostgreSQL 연결이 없는 단위 테스트 실행");
    return;
  }
  const matches = await matchKakaoPlacesToSeoulTourismRestaurants([place()], { persistExact: false });
  const match = matches.get("kakao-1");
  if (!match) {
    context.skip("서울관광재단 전체 데이터가 적재되지 않은 DB");
    return;
  }
  assert.equal(match.status, "exact");
  assert.equal(match.candidates[0].sourceRestaurantId, "151683");
  assert.equal(match.candidates[0].menuCount, 4);
  assert.ok(match.candidates[0].menus.some((menu) => menu.nameKo === "육회" && menu.nameEn === "Beef Tartare"));
});
