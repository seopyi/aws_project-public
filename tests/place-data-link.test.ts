import assert from "node:assert/strict";
import test from "node:test";
import { exactSeoulTourismRestaurantCandidate } from "@/lib/place-data-link";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { SeoulTourismRestaurantIdentity } from "@/lib/seoul-tourism-restaurant-match";

function place(placeName: string, district = "강남구"): KakaoPlace {
  return {
    id: `kakao-${placeName}`,
    placeName,
    categoryName: "음식점 > 카페",
    phone: "",
    addressName: `서울 ${district}`,
    roadAddressName: `서울 ${district}`,
    longitude: 127,
    latitude: 37.5,
    placeUrl: "https://place.map.kakao.com/test",
    distanceMeters: 100,
  };
}

function restaurant(overrides: Partial<SeoulTourismRestaurantIdentity> = {}): SeoulTourismRestaurantIdentity {
  return {
    sourceRestaurantId: "109123",
    nameKo: "설빙",
    branchKo: "강남역점",
    regionKo: "강남구",
    menuCount: 93,
    ...overrides,
  };
}

test("2자 브랜드도 상호+지점+자치구가 유일하게 완전 일치하면 정확 연결한다", () => {
  const matched = exactSeoulTourismRestaurantCandidate(place("설빙 강남역점"), [
    restaurant(),
    restaurant({ sourceRestaurantId: "107591", branchKo: "교대역점", regionKo: "서초구" }),
  ]);
  assert.equal(matched?.sourceRestaurantId, "109123");
});

test("지점이 데이터에 없거나 자치구가 다르면 정확 연결하지 않는다", () => {
  assert.equal(exactSeoulTourismRestaurantCandidate(place("설빙 양재역점"), [restaurant()]), undefined);
  assert.equal(exactSeoulTourismRestaurantCandidate(place("설빙 강남역점", "서초구"), [restaurant()]), undefined);
});

test("같은 상호+지점+자치구 후보가 둘이면 자동 확정하지 않는다", () => {
  assert.equal(exactSeoulTourismRestaurantCandidate(place("설빙 강남역점"), [
    restaurant(),
    restaurant({ sourceRestaurantId: "duplicate" }),
  ]), undefined);
});

test("지점명이 없어도 이름과 자치구 조합이 유일하면 정확 확정한다", () => {
  const matched = exactSeoulTourismRestaurantCandidate(place("자매집", "종로구"), [
    restaurant({ sourceRestaurantId: "151683", nameKo: "자매집", branchKo: undefined, regionKo: "종로구" }),
  ]);
  assert.equal(matched?.sourceRestaurantId, "151683");
});

test("지점 없는 이름과 자치구가 중복되면 자동 확정하지 않는다", () => {
  assert.equal(exactSeoulTourismRestaurantCandidate(place("자매집", "종로구"), [
    restaurant({ sourceRestaurantId: "a", nameKo: "자매집", branchKo: undefined, regionKo: "종로구" }),
    restaurant({ sourceRestaurantId: "b", nameKo: "자매집", branchKo: undefined, regionKo: "종로구" }),
  ]), undefined);
});

test("DB 전체에 숨은 동명 후보가 있으면 조회된 후보가 하나여도 자동 확정하지 않는다", () => {
  assert.equal(exactSeoulTourismRestaurantCandidate(place("자매집", "종로구"), [
    restaurant({
      sourceRestaurantId: "a",
      nameKo: "자매집",
      branchKo: undefined,
      regionKo: "종로구",
      baseDistrictPeerCount: 2,
    }),
  ]), undefined);
});
