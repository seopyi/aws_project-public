import assert from "node:assert/strict";
import test from "node:test";
import catalog from "@/data/generated/who-iuis-detailed.json";

test("업로드한 WHO/IUIS joint table을 식약처 19종 상세 카탈로그로 축약한다", () => {
  assert.equal(catalog.meta.sourceRows, 1638);
  assert.equal(catalog.meta.proteins, 136);
  assert.equal(catalog.meta.isoallergens, 187);
  assert.equal(catalog.categories.length, 19);
});

test("난류는 Gal d 1 단백질과 정확한 아이소알레르겐을 포함한다", () => {
  const egg = catalog.categories.find((category) => category.allergen === "egg");
  const galD1 = egg?.proteins.find((protein) => protein.name === "Gal d 1");
  assert.equal(galD1?.biochemicalName, "Ovomucoid");
  assert.ok(galD1?.isoallergens.some((isoallergen) => isoallergen.name === "Gal d 1.0101"));
  assert.deepEqual(galD1?.allergenicityReferences, ["6601671"]);
});

test("땅콩·밀의 전체 단백질과 아이소알레르겐을 6개 제한 없이 유지한다", () => {
  const peanut = catalog.categories.find((category) => category.allergen === "peanut");
  const wheat = catalog.categories.find((category) => category.allergen === "wheat");
  assert.equal(peanut?.proteins.length, 19);
  assert.equal(wheat?.proteins.length, 28);
  assert.equal(wheat?.proteins.reduce((count, protein) => count + protein.isoallergens.length, 0), 42);
});

test("난류·고등어·게·새우·조개류 상세를 공식 식품 선택에 연결할 수 있다", () => {
  const expected = { egg: 5, mackerel: 2, crab: 9, shrimp: 17, shellfish: 3 } as const;
  for (const [allergen, proteins] of Object.entries(expected)) {
    const category = catalog.categories.find((item) => item.allergen === allergen);
    assert.equal(category?.proteins.length, proteins, `${allergen} 단백질 수`);
    assert.ok(category?.proteins.every((protein) => protein.name && protein.officialUrl));
  }
});

test("단백질이 아닌 아황산류에는 WHO/IUIS 상세를 만들지 않는다", () => {
  const sulfites = catalog.categories.find((category) => category.allergen === "sulfites");
  assert.deepEqual(sulfites?.proteins, []);
});
