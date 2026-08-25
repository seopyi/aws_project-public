import assert from "node:assert/strict";
import test from "node:test";
import {
  bestScanPlaceCandidate,
  inferScanCuisine,
  nearestScanPlaceCandidate,
  rankScanPlaceCandidates,
  SCAN_PLACE_CONFIRMATION_RADIUS_METERS,
} from "@/lib/scan-place-link";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { MenuItem } from "@/lib/types";

function place(id: string, distanceMeters: number, categoryName = "음식점 > 한식", placeName = `식당 ${id}`, phone = ""): KakaoPlace {
  return {
    id,
    placeName,
    categoryName,
    phone,
    addressName: "서울",
    roadAddressName: "서울 테스트로",
    longitude: 127,
    latitude: 37,
    placeUrl: `https://place.map.kakao.com/${id}`,
    distanceMeters,
  };
}

function menu(id: string, name: string, category = "메뉴"): MenuItem {
  return {
    id,
    storeId: "scan:test",
    name,
    nameEn: name,
    price: 10000,
    category,
    description: "",
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: [],
    crossContact: [],
  };
}

test("스캔 뒤에는 허용 반경 안 가장 가까운 식당 한 곳만 질문 후보로 고른다", () => {
  const candidate = nearestScanPlaceCandidate([place("second", 80), place("nearest", 15), place("third", 40)]);
  assert.equal(candidate?.id, "nearest");
  assert.equal(candidate?.distanceMeters, 15);
});

test("가까운 식당이 없으면 장소를 추측해 연결하지 않는다", () => {
  const candidate = nearestScanPlaceCandidate([place("far", SCAN_PLACE_CONFIRMATION_RADIUS_METERS + 1)]);
  assert.equal(candidate, undefined);
});

test("파스타·리조또 메뉴 조합을 양식으로 추론한다", () => {
  const inferred = inferScanCuisine([menu("pasta", "봉골레 파스타"), menu("risotto", "버섯 리조또")]);
  assert.equal(inferred?.id, "western");
  assert.equal(inferred?.matchedMenuCount, 2);
});

test("중식과 한식 대표 메뉴 조합도 서로 다른 업종으로 분류한다", () => {
  assert.equal(inferScanCuisine([menu("jjajang", "짜장면"), menu("jjamppong", "짬뽕")])?.id, "chinese");
  assert.equal(inferScanCuisine([menu("sundubu", "순두부찌개"), menu("kimchi", "김치찌개")])?.id, "korean");
});

test("가장 가까운 한식당보다 메뉴 조합과 업종이 맞는 양식당을 우선한다", () => {
  const menus = [menu("pasta", "봉골레 파스타"), menu("risotto", "버섯 리조또")];
  const candidate = bestScanPlaceCandidate([
    place("nearest-korean", 10, "음식점 > 한식"),
    place("matching-western", 80, "음식점 > 양식 > 이탈리안"),
  ], menus);
  assert.equal(candidate?.id, "matching-western");
  assert.equal(candidate?.match?.inferredCuisine, "western");
  assert.equal(candidate?.match?.breakdown.cuisine, 25);
  assert.equal(candidate?.match?.breakdown.menuCombination, 15);
});

test("메뉴판에 실제로 보인 상호나 전화번호가 일치하면 거리보다 강한 신호로 쓴다", () => {
  const menus = [menu("pasta", "크림 파스타")];
  const ranked = rankScanPlaceCandidates([
    place("nearest", 10, "음식점 > 양식 > 이탈리안", "다른 파스타"),
    place("named", 120, "음식점 > 양식 > 이탈리안", "오후의 파스타", "02-123-4567"),
  ], menus, { nameText: "오후의 파스타", phoneText: "02 123 4567" });
  assert.equal(ranked[0].place.id, "named");
  assert.equal(ranked[0].match.breakdown.identity, 50);
  assert.ok(ranked[0].match.signals.includes("restaurant-name"));
  assert.ok(ranked[0].match.signals.includes("phone"));
});
