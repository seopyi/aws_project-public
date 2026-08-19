import assert from "node:assert/strict";
import test from "node:test";
import { FOOD_ALLERGEN_BY_ID, FOOD_ALLERGEN_CATALOG } from "@/data/food-allergens";

test("잣을 실제 식품으로 제공하고 소나무 종별 WHO/IUIS 단백질을 연결한다", () => {
  const pineNut = FOOD_ALLERGEN_BY_ID.get("pine-nut");
  assert.ok(pineNut);
  assert.equal(pineNut.labelKo, "잣");
  assert.equal(pineNut.officialAllergen, "pine-nut");
  assert.deepEqual(pineNut.proteins.map((protein) => protein.name).sort(), ["Pin k 2", "Pin p 1", "Pin y 2"]);
});

test("아몬드·캐슈·피스타치오는 땅콩이나 호두로 합치지 않는다", () => {
  for (const id of ["almond", "cashew", "pistachio"]) {
    const source = FOOD_ALLERGEN_BY_ID.get(id);
    assert.ok(source);
    assert.equal(source.officialAllergen, undefined);
    assert.ok(source.proteins.length > 0);
  }
});

test("사용자 제공 CSV에서 실제 식품과 단백질 상세를 생성했다", () => {
  assert.equal(FOOD_ALLERGEN_CATALOG.meta.sourceRows, 1638);
  assert.equal(FOOD_ALLERGEN_CATALOG.meta.sources, 81);
  assert.equal(FOOD_ALLERGEN_CATALOG.meta.proteins, 219);
  assert.equal(FOOD_ALLERGEN_CATALOG.meta.isoallergens, 314);
});

test("주요 식품도 실제 재료 단위로 내려가 부모 공식 분류를 유지한다", () => {
  const expected = [
    ["quail-egg", "egg"],
    ["cheese", "milk"],
    ["gazami-crab", "crab"],
    ["whiteleg-shrimp", "shrimp"],
    ["bacon", "pork"],
    ["oyster", "shellfish"],
  ] as const;

  for (const [id, officialAllergen] of expected) {
    const source = FOOD_ALLERGEN_BY_ID.get(id);
    assert.ok(source);
    assert.equal(source.group, "major-foods");
    assert.equal(source.officialAllergen, officialAllergen);
  }
});

test("같은 동물 유래라도 난류·닭고기와 우유·쇠고기 단백질을 섞지 않는다", () => {
  assert.deepEqual(FOOD_ALLERGEN_BY_ID.get("chicken-egg")?.proteins.map((item) => item.name), ["Gal d 1", "Gal d 2", "Gal d 3", "Gal d 4", "Gal d 6"]);
  assert.deepEqual(FOOD_ALLERGEN_BY_ID.get("chicken-meat")?.proteins.map((item) => item.name), ["Gal d 5", "Gal d 7", "Gal d 8", "Gal d 9", "Gal d 10"]);
  assert.deepEqual(FOOD_ALLERGEN_BY_ID.get("beef-meat")?.proteins.map((item) => item.name), ["Bos d 6", "Bos d 13"]);
  assert.equal(FOOD_ALLERGEN_BY_ID.get("cows-milk")?.proteins.some((item) => item.name === "Bos d 6"), false);
});
