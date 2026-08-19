import assert from "node:assert/strict";
import test from "node:test";
import { fixtureKakaoPlaces } from "@/data/restaurant-menu-db";
import { parseRestaurantIntent, recommendRestaurants } from "@/lib/restaurant-recommendation";

const center = { latitude: 37.497942, longitude: 127.027621 };

test("자연어에서 음식 의도와 알레르기를 함께 분리한다", () => {
  const intent = parseRestaurantIntent("나 우유랑 땅콩 알레르기 있는데 파스타 먹고 싶어", []);
  assert.equal(intent.keyword, "파스타");
  assert.deepEqual(intent.allergies.sort(), ["milk", "peanut"]);
  assert.deepEqual(intent.inferredAllergies.sort(), ["milk", "peanut"]);
  assert.deepEqual(intent.inferredFoodAllergens, ["peanut", "cows-milk"]);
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
