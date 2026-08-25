import assert from "node:assert/strict";
import test from "node:test";
import { fixtureKakaoPlaces } from "@/data/restaurant-menu-db";
import { parseRestaurantIntent, recommendRestaurants } from "@/lib/restaurant-recommendation";
import type { KakaoPlace, PlaceDataLink, SeoulTourismPlaceMatch } from "@/lib/restaurant-types";

const center = { latitude: 37.497942, longitude: 127.027621 };

test("자연어에서 음식 의도와 알레르기를 함께 분리한다", () => {
  const intent = parseRestaurantIntent("나 우유랑 땅콩 알레르기 있는데 파스타 먹고 싶어", []);
  assert.equal(intent.keyword, "파스타");
  assert.deepEqual(intent.allergies.sort(), ["milk", "peanut"]);
  assert.deepEqual(intent.inferredAllergies.sort(), ["milk", "peanut"]);
  assert.deepEqual(intent.inferredFoodAllergens, ["peanut", "cows-milk"]);
});

test("교촌치킨의 치킨을 알레르기로 오인해 브랜드 검색어를 지우지 않는다", () => {
  const exact = parseRestaurantIntent("교촌치킨", []);
  assert.equal(exact.keyword, "교촌치킨");
  assert.deepEqual(exact.inferredAllergies, []);

  const natural = parseRestaurantIntent("교촌치킨 먹고 싶어", []);
  assert.equal(natural.keyword, "교촌치킨");
  assert.deepEqual(natural.inferredAllergies, []);
});

test("알레르기 문맥이 있으면 기존처럼 우유와 땅콩만 조건으로 분리한다", () => {
  const intent = parseRestaurantIntent("우유랑 땅콩 알레르기 있는데 교촌치킨 먹고 싶어", []);
  assert.equal(intent.keyword, "교촌치킨");
  assert.deepEqual(intent.inferredAllergies.sort(), ["milk", "peanut"]);

  const attachedParticle = parseRestaurantIntent("우유 알레르기인데 교촌치킨 먹고 싶어", []);
  assert.equal(attachedParticle.keyword, "교촌치킨");
  assert.deepEqual(attachedParticle.inferredAllergies, ["milk"]);
});

test("잣은 공식 19종으로 연결하고, 확장 식품 데이터가 없으면 후보로 단정하지 않는다", () => {
  const pineIntent = parseRestaurantIntent("잣 알레르기 있는데 파스타 먹고 싶어", []);
  assert.equal(pineIntent.keyword, "파스타");
  assert.deepEqual(pineIntent.foodAllergens, ["pine-nut"]);
  assert.ok(pineIntent.allergies.includes("pine-nut"));

  const intent = parseRestaurantIntent("아몬드 알레르기 있는데 파스타 먹고 싶어", []);
  const recommendations = recommendRestaurants(fixtureKakaoPlaces("파스타", center.latitude, center.longitude), intent.allergies, intent.foodAllergens);
  const first = recommendations.find((restaurant) => restaurant.place.id === "demo-pasta-a");
  assert.equal(first?.candidateMenuCount, 1);
  assert.equal(first?.unknownMenuCount, 4);
});

test("파스타 식당은 우유·땅콩 조건으로 후보·제외·정보 부족을 나눈다", () => {
  const recommendations = recommendRestaurants(fixtureKakaoPlaces("파스타", center.latitude, center.longitude), ["milk", "peanut"]);
  const first = recommendations[0];
  assert.equal(first.place.id, "demo-pasta-a");
  assert.equal(first.checkableMenuCount, 5);
  assert.equal(first.candidateMenuCount, 2);
  assert.equal(first.excludedMenuCount, 3);
  assert.equal(first.menus.find((menu) => menu.id === "cream-pasta")?.verdict, "avoid");
  const second = recommendations.find((restaurant) => restaurant.place.id === "demo-pasta-b");
  assert.equal(second?.menus.find((menu) => menu.id === "vongole")?.verdict, "unknown");
});

test("같은 이름이어도 카카오 식당 ID가 다르면 우리 메뉴 DB와 연결하지 않는다", () => {
  const [known] = fixtureKakaoPlaces("파스타", center.latitude, center.longitude);
  const [recommendation] = recommendRestaurants([{ ...known, id: "different-kakao-id" }], ["milk"]);
  assert.equal(recommendation.linkStatus, "unlinked");
  assert.equal(recommendation.checkableMenuCount, 0);
  assert.equal(recommendation.candidateMenuCount, 0);
});

test("새우 조건의 일반 추천은 순두부집 6개, 돈까스집 5개 후보를 우선한다", () => {
  const recommendations = recommendRestaurants(fixtureKakaoPlaces("음식점", center.latitude, center.longitude), ["shrimp"]);
  const soondubu = recommendations.find((restaurant) => restaurant.place.id === "demo-soondubu");
  const donkatsu = recommendations.find((restaurant) => restaurant.place.id === "demo-donkatsu");
  const chinese = recommendations.find((restaurant) => restaurant.place.id === "demo-chinese");
  assert.equal(soondubu?.candidateMenuCount, 6);
  assert.equal(soondubu?.excludedMenuCount, 2);
  assert.equal(donkatsu?.candidateMenuCount, 5);
  assert.equal(donkatsu?.excludedMenuCount, 0);
  assert.equal(chinese?.recommendation, "caution");
});

test("실제 Kakao 프랜차이즈 지점은 브랜드 공식표를 참고 연결하지만 후보 메뉴를 만들지 않는다", () => {
  const [recommendation] = recommendRestaurants([{
    id: "real-dominos-branch",
    placeName: "도미노피자 강남점",
    categoryName: "음식점 > 패스트푸드 > 피자",
    phone: "",
    addressName: "서울 강남구",
    roadAddressName: "서울 강남구",
    longitude: 127.02,
    latitude: 37.49,
    placeUrl: "https://place.map.kakao.com/real-dominos-branch",
    distanceMeters: 200,
  }], ["milk"]);

  assert.equal(recommendation.linkStatus, "official-brand-reference");
  assert.equal(recommendation.evidence.level, "official-brand");
  assert.equal(recommendation.candidateMenuCount, 0);
  assert.ok(recommendation.checkableMenuCount > 0);
  assert.ok(recommendation.excludedMenuCount > 0);
});

test("영구 연결된 프랜차이즈 지점은 정확 장소 상태지만 지점 판매 메뉴 후보는 만들지 않는다", () => {
  const place: KakaoPlace = {
    id: "real-dominos-branch",
    placeName: "도미노피자 강남점",
    categoryName: "음식점 > 패스트푸드 > 피자",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구",
    longitude: 127.02, latitude: 37.49,
    placeUrl: "https://place.map.kakao.com/real-dominos-branch", distanceMeters: 200,
  };
  const link: PlaceDataLink = {
    kakaoPlaceId: place.id,
    targetType: "franchise-brand",
    targetId: "dominos-korea",
    linkStatus: "auto-exact",
    matchMethod: "brand-alias-exact",
    matchSignals: ["kakao-food-category", "brand-alias-prefix-exact"],
    confirmedAt: "2026-08-25T00:00:00.000Z",
  };
  const [recommendation] = recommendRestaurants([place], ["milk"], [], new Map(), new Map([[place.id, link]]));
  assert.equal(recommendation.linkStatus, "franchise-branch-exact");
  assert.equal(recommendation.placeIdentity, "exact");
  assert.equal(recommendation.menuDataScope, "brand-reference");
  assert.equal(recommendation.candidateMenuCount, 0);
});

test("설빙 지점은 관광 메뉴보다 연결된 브랜드 알레르기표를 우선 보여준다", () => {
  const place: KakaoPlace = {
    id: "23998451", placeName: "설빙 강남역점", categoryName: "음식점 > 카페",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구 테헤란로",
    longitude: 127.02, latitude: 37.49,
    placeUrl: "https://place.map.kakao.com/23998451", distanceMeters: 200,
  };
  const placeLink: PlaceDataLink = {
    kakaoPlaceId: place.id,
    targetType: "seoul-tourism-restaurant",
    targetId: "109123",
    linkStatus: "auto-exact",
    matchMethod: "name-branch-district-exact",
    matchSignals: ["name-and-branch-exact", "district-match"],
    sourceDataVersion: "2023-01-11",
    confirmedAt: "2026-08-25T00:00:00.000Z",
  };
  const datasetMatch: SeoulTourismPlaceMatch = {
    status: "exact",
    placeLink,
    candidates: [{
      sourceRestaurantId: "109123", sourceDataVersion: "2023-01-11",
      nameKo: "설빙", branchKo: "강남역점", regionKo: "강남구",
      menuCount: 93, score: 100, signals: ["name-and-branch-exact", "district-match"], menus: [],
    }],
  };
  const [recommendation] = recommendRestaurants([place], ["milk"], [], new Map([[place.id, datasetMatch]]));
  assert.equal(recommendation.linkStatus, "official-brand-reference");
  assert.equal(recommendation.evidence.level, "official-brand");
  assert.equal(recommendation.menuDataScope, "brand-reference");
  assert.equal(recommendation.checkableMenuCount, 97);
  assert.ok(recommendation.excludedMenuCount > 0);
  assert.equal(recommendation.candidateMenuCount, 0);
});

test("영구 연결된 설빙 지점은 프랜차이즈 정확 연결과 공식 제공표 97개를 반환한다", () => {
  const place: KakaoPlace = {
    id: "23998451", placeName: "설빙 강남역점", categoryName: "음식점 > 카페",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구 테헤란로",
    longitude: 127.02, latitude: 37.49,
    placeUrl: "https://place.map.kakao.com/23998451", distanceMeters: 200,
  };
  const link: PlaceDataLink = {
    kakaoPlaceId: place.id,
    targetType: "franchise-brand",
    targetId: "sulbing-korea",
    linkStatus: "auto-exact",
    matchMethod: "brand-alias-exact",
    matchSignals: ["kakao-food-category", "brand-alias-prefix-exact"],
    sourceDataVersion: "2026-08-25",
    confirmedAt: "2026-08-25T00:00:00.000Z",
  };
  const [recommendation] = recommendRestaurants([place], ["milk"], [], new Map(), new Map([[place.id, link]]));
  assert.equal(recommendation.linkStatus, "franchise-branch-exact");
  assert.equal(recommendation.placeIdentity, "exact");
  assert.equal(recommendation.evidence.level, "official-brand");
  assert.equal(recommendation.brandDisclosure?.sourceType, "official-provided-workbook");
  assert.equal(recommendation.checkableMenuCount, 97);
  assert.ok(recommendation.excludedMenuCount > 0);
  assert.equal(recommendation.candidateMenuCount, 0);
});

test("일반 관광 식당 정확 연결은 장소 동일성만 확정하고 공공 메뉴를 안전 후보로 승격하지 않는다", () => {
  const place: KakaoPlace = {
    id: "tourism-only", placeName: "관광식당 강남역점", categoryName: "음식점 > 한식",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구 테헤란로",
    longitude: 127.02, latitude: 37.49,
    placeUrl: "https://place.map.kakao.com/tourism-only", distanceMeters: 200,
  };
  const placeLink: PlaceDataLink = {
    kakaoPlaceId: place.id,
    targetType: "seoul-tourism-restaurant",
    targetId: "tourism-only-source",
    linkStatus: "auto-exact",
    matchMethod: "name-branch-district-exact",
    matchSignals: ["name-and-branch-exact", "district-match"],
    sourceDataVersion: "2023-01-11",
    confirmedAt: "2026-08-25T00:00:00.000Z",
  };
  const datasetMatch: SeoulTourismPlaceMatch = {
    status: "exact",
    placeLink,
    candidates: [{
      sourceRestaurantId: "tourism-only-source", sourceDataVersion: "2023-01-11",
      nameKo: "관광식당", branchKo: "강남역점", regionKo: "강남구",
      menuCount: 93, score: 100, signals: ["name-and-branch-exact", "district-match"], menus: [],
    }],
  };
  const [recommendation] = recommendRestaurants([place], ["milk"], [], new Map([[place.id, datasetMatch]]));
  assert.equal(recommendation.linkStatus, "seoul-tourism-exact");
  assert.equal(recommendation.placeIdentity, "exact");
  assert.equal(recommendation.menuDataScope, "historical-public");
  assert.equal(recommendation.evidence.level, "public-menu-only");
  assert.equal(recommendation.candidateMenuCount, 0);
  assert.equal(recommendation.unknownMenuCount, 93);
});
