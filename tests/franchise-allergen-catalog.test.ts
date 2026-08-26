import assert from "node:assert/strict";
import test from "node:test";
import {
  enrichMenusWithFranchiseDisclosure,
  FRANCHISE_ALLERGEN_CATALOG,
  franchiseDisclosureForPlaceName,
  franchiseDisclosureForExactKakaoPlace,
  franchiseDemoMenus,
  franchiseMenuItems,
} from "@/lib/franchise-allergen-catalog";
import { judgeMenu } from "@/lib/judge";
import type { MenuItem, Profile } from "@/lib/types";

const emptyProfile: Profile = { language: "ko", allergies: [], foodAllergens: [], diets: [], accessibilityMode: false };

function scannedMenu(name: string): MenuItem {
  return {
    id: `scan-${name}`,
    storeId: "scan",
    name,
    nameEn: name,
    price: 19_000,
    category: "치킨",
    description: "촬영 메뉴",
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: [],
    crossContact: [],
  };
}

test("출처 등급을 나눈 5개 브랜드 369개 메뉴를 카탈로그에 포함한다", () => {
  assert.equal(FRANCHISE_ALLERGEN_CATALOG.brands.length, 5);
  assert.equal(franchiseMenuItems().length, 369);
});

test("설빙 공식 제공 엑셀 97개 메뉴와 인절미설빙 알레르겐을 구조화한다", () => {
  const disclosure = franchiseDisclosureForPlaceName("설빙 강남역점");
  assert.equal(disclosure?.brandId, "sulbing-korea");
  assert.equal(disclosure?.sourceType, "official-provided-workbook");
  assert.equal(disclosure?.evidenceLevel, "official-brand");
  assert.equal(disclosure?.menus.length, 97);
  const menu = disclosure?.menus.find((item) => item.name === "인절미설빙");
  assert.deepEqual(
    menu?.ingredients.flatMap((ingredient) => ingredient.allergens ?? []),
    ["milk", "soy", "wheat"],
  );
  assert.equal(judgeMenu(menu!, emptyProfile).verdict, "safe");
  assert.equal(judgeMenu(menu!, { ...emptyProfile, allergies: ["milk"] }).verdict, "avoid");
});

test("호식이 양념치킨의 공개 알레르겐을 구조화한다", () => {
  const menu = franchiseMenuItems().find((item) => item.name === "양념치킨" && item.provenance?.brandId === "hosigi-two-chickens");
  assert.ok(menu);
  assert.deepEqual(
    menu.ingredients.flatMap((ingredient) => ingredient.allergens ?? []),
    ["egg", "milk", "peanut", "soy", "wheat", "tomato", "chicken", "beef"],
  );
});

test("fixture는 알레르기 충돌이 명확한 호식이 메뉴 4개를 제공한다", () => {
  assert.deepEqual(
    franchiseDemoMenus().map((menu) => menu.name).sort(),
    ["간장치킨", "양념치킨", "청양고추마요치킨", "후라이드치킨"].sort(),
  );
});

test("상호와 메뉴명이 정확히 맞을 때만 촬영 메뉴에 공개표를 연결한다", () => {
  const matched = enrichMenusWithFranchiseDisclosure(
    [scannedMenu("양념치킨")],
    { nameText: "호식이두마리치킨 강남점" },
  )[0];
  assert.equal(matched.provenance?.source, "franchise-disclosure");
  assert.ok(matched.ingredients.some((ingredient) => ingredient.allergens?.includes("milk")));

  const wrongBrand = enrichMenusWithFranchiseDisclosure(
    [scannedMenu("양념치킨")],
    { nameText: "전혀 다른 치킨집" },
  )[0];
  assert.equal(wrongBrand.provenance, undefined);
});

test("공통 메뉴가 여러 개 겹쳐도 상호가 없으면 브랜드를 추론하지 않는다", () => {
  const chickenMenus = enrichMenusWithFranchiseDisclosure([scannedMenu("양념치킨"), scannedMenu("청양고추마요치킨")]);
  assert.equal(chickenMenus.every((menu) => menu.provenance === undefined), true);

  const cafeMenus = enrichMenusWithFranchiseDisclosure([scannedMenu("카푸치노"), scannedMenu("아메리카노")]);
  assert.equal(cafeMenus.every((menu) => menu.provenance === undefined), true);
});

test("공개표 충돌은 회피하고 비충돌은 안전 보장이 아닌 조건상 후보로 판정한다", () => {
  const menus = franchiseDemoMenus();
  const milkProfile = { ...emptyProfile, allergies: ["milk"] } satisfies Profile;
  assert.equal(judgeMenu(menus.find((menu) => menu.name === "양념치킨")!, milkProfile).verdict, "avoid");
  assert.equal(judgeMenu(menus.find((menu) => menu.name === "후라이드치킨")!, milkProfile).verdict, "safe");
});

test("출처가 공식 확인되지 않은 제공 이미지는 비충돌이어도 확인 필요로 남긴다", () => {
  const menu = franchiseMenuItems().find((item) => item.provenance?.brandId === "momstouch");
  assert.ok(menu);
  assert.equal(judgeMenu(menu, emptyProfile).verdict, "ask");
});

test("공식표에 지원 알레르겐이 없는 메뉴는 비충돌 후보로 승격하지 않는다", () => {
  const menu = franchiseMenuItems().find((item) => item.name === "치킨무" && item.provenance?.brandId === "hosigi-two-chickens");
  assert.ok(menu);
  assert.equal(menu.ingredients.length, 0);
  assert.equal(judgeMenu(menu, emptyProfile).verdict, "ask");
});

test("실제 지점 상호에서는 브랜드 공개표를 찾되 지점 메뉴라고 주장하지 않는다", () => {
  const disclosure = franchiseDisclosureForPlaceName("도미노피자 강남점");
  assert.equal(disclosure?.brandId, "dominos-korea");
  assert.equal(disclosure?.evidenceLevel, "official-brand");
  assert.ok((disclosure?.menus.length ?? 0) > 0);
});

test("카카오 음식점 상호의 브랜드 별칭이 앞에서 정확히 맞을 때만 지점 브랜드를 확정한다", () => {
  const base = {
    id: "kakao-dominos", placeName: "도미노피자 강남점", categoryName: "음식점 > 피자",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구",
    longitude: 127, latitude: 37.5, placeUrl: "https://place.map.kakao.com/test", distanceMeters: 10,
  };
  assert.equal(franchiseDisclosureForExactKakaoPlace(base)?.brandId, "dominos-korea");
  assert.equal(franchiseDisclosureForExactKakaoPlace({ ...base, placeName: "설빙 강남역점", categoryName: "음식점 > 카페" })?.brandId, "sulbing-korea");
  assert.equal(franchiseDisclosureForExactKakaoPlace({ ...base, categoryName: "서비스 > 교육" }), undefined);
  assert.equal(franchiseDisclosureForExactKakaoPlace({ ...base, placeName: "강남 도미노 게임장" }), undefined);
});
