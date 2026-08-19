import assert from "node:assert/strict";
import test from "node:test";
import { seedMenus } from "@/data/seed";
import { judgeMenu, judgeMenus } from "@/lib/judge";
import type { MenuItem, Profile } from "@/lib/types";

const emptyProfile: Profile = { language: "ko", allergies: [], iuisAllergens: [], diets: [], accessibilityMode: false };

test("검증되지 않은 메뉴는 충돌이 없어도 safe가 아니다", () => {
  const unverified = seedMenus.find((menu) => menu.id === "doenjang-jjigae");
  assert.ok(unverified);
  assert.equal(judgeMenu(unverified, emptyProfile).verdict, "ask");
});

test("검증된 메뉴이면서 프로필 충돌이 없을 때만 safe다", () => {
  const verified = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(verified);
  assert.equal(judgeMenu(verified, emptyProfile).verdict, "safe");
});

test("검증 여부보다 명시적 알레르기 충돌을 우선해 avoid로 판정한다", () => {
  const seafood = seedMenus.find((menu) => menu.id === "haemul-pajeon");
  assert.ok(seafood);
  const profile: Profile = { ...emptyProfile, allergies: ["shrimp"] };
  const result = judgeMenu(seafood, profile);
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.includes("새우")));
});

test("WHO/IUIS 상세만 선택해도 부모 식품 알레르기를 적용한다", () => {
  const seafood = seedMenus.find((menu) => menu.id === "haemul-pajeon");
  assert.ok(seafood);
  const profile: Profile = {
    ...emptyProfile,
    allergies: [],
    iuisAllergens: [{ allergen: "egg", name: "Gal d 1", biochemicalName: "Ovomucoid" }],
  };
  const result = judgeMenu(seafood, profile);
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.includes("Gal d 1 (Ovomucoid)")));
});

test("WHO/IUIS 아이소알레르겐 선택명을 판정 이유에 보존한다", () => {
  const seafood = seedMenus.find((menu) => menu.id === "haemul-pajeon");
  assert.ok(seafood);
  const profile: Profile = {
    ...emptyProfile,
    allergies: [],
    iuisAllergens: [{ allergen: "egg", name: "Gal d 1", biochemicalName: "Ovomucoid", isoName: "Gal d 1.0101" }],
  };
  const result = judgeMenu(seafood, profile);
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.includes("Gal d 1.0101 (Ovomucoid)")));
});

test("종교·채식 조건도 재료 단위로 충돌을 계산한다", () => {
  const pork = seedMenus.find((menu) => menu.id === "kimchi-jjigae");
  assert.ok(pork);
  const profile: Profile = { ...emptyProfile, diets: ["halal"] };
  assert.equal(judgeMenu(pork, profile).verdict, "avoid");
});

test("결과는 safe, ask, avoid 순서로 정렬된다", () => {
  const custom: MenuItem[] = [seedMenus[3], seedMenus[1], seedMenus[2]];
  const profile: Profile = { ...emptyProfile, allergies: ["shrimp"] };
  assert.deepEqual(judgeMenus(custom, profile).map((menu) => menu.verdict), ["safe", "ask", "avoid"]);
});

test("공식 19종 밖의 세부 식품 정보가 없으면 검증 메뉴도 safe로 단정하지 않는다", () => {
  const verified = seedMenus.find((menu) => menu.id === "bulgogi");
  assert.ok(verified);
  const result = judgeMenu(verified, { ...emptyProfile, foodAllergens: ["almond"] });
  assert.equal(result.verdict, "ask");
  assert.ok(result.reasons.some((reason) => reason.includes("아몬드")));
});

test("메뉴 재료에 세부 식품이 명시되면 정확한 식품명으로 충돌한다", () => {
  const menu: MenuItem = {
    id: "almond-salad", storeId: "test", name: "아몬드 샐러드", nameEn: "Almond Salad", price: 10000,
    category: "샐러드", description: "", emoji: "🥗", spiceLevel: 0, crossContact: [], verifiedAt: "2026-08-19T00:00:00.000Z",
    ingredients: [{ name: "아몬드", nameEn: "Almond", foodAllergens: ["almond"] }],
  };
  const result = judgeMenu(menu, { ...emptyProfile, foodAllergens: ["almond"] });
  assert.equal(result.verdict, "avoid");
  assert.ok(result.reasons.some((reason) => reason.includes("세부 식품: 아몬드")));
});
