import assert from "node:assert/strict";
import test from "node:test";
import { parseRestaurantRecommendationRequest } from "@/lib/restaurant-recommendation-request";

test("주변 검색의 위치와 알레르기를 JSON 본문에서 검증한다", () => {
  const parsed = parseRestaurantRecommendationRequest({
    query: "잣 알레르기 있는데 한식",
    latitude: 37.4979,
    longitude: 127.0276,
    allergies: ["pine-nut", "not-real", "pine-nut"],
    foodAllergens: ["pine-nut", "not-real"],
  });

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.value.allergies, ["pine-nut"]);
    assert.deepEqual(parsed.value.foodAllergens, ["pine-nut"]);
    assert.equal(parsed.value.latitude, 37.4979);
  }
});

test("범위를 벗어난 위치는 주변 검색에 사용하지 않는다", () => {
  const parsed = parseRestaurantRecommendationRequest({ latitude: 120, longitude: 127 });
  assert.deepEqual(parsed, { ok: false, error: "유효한 현재 위치가 필요합니다." });
});

test("클라이언트가 fixture를 보내도 주변 검색 모드로 채택하지 않는다", () => {
  const parsed = parseRestaurantRecommendationRequest({ mode: "fixture", latitude: 37.4979, longitude: 127.0276 });
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal("mode" in parsed.value, false);
});
