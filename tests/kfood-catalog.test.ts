import assert from "node:assert/strict";
import test from "node:test";
import {
  findOfficialKFoodByKoreanName,
  kfoodCatalog,
  normalizeKFoodLocale,
  searchKFoodCatalog,
} from "@/lib/kfood-catalog";

test("실제 원천 파일의 행 수와 정제·연결 결과를 카탈로그 메타데이터에 보존한다", () => {
  assert.equal(kfoodCatalog.meta.officialMenuCount, 800);
  assert.equal(kfoodCatalog.meta.recipeCount, 537);
  assert.equal(kfoodCatalog.meta.recipeUniqueNameCount, 533);
  assert.equal(kfoodCatalog.meta.sourceIngredientRowCount, 6104);
  assert.equal(kfoodCatalog.meta.linkedIngredientRowCount, 5933);
  assert.equal(kfoodCatalog.meta.orphanIngredientRowCount, 171);
  assert.equal(kfoodCatalog.meta.orphanRecipeIdCount, 38);
  assert.equal(kfoodCatalog.meta.exactMatchedRecipeCount, 144);
  assert.equal(kfoodCatalog.meta.exactMatchedUniqueNameCount, 142);
  assert.ok(kfoodCatalog.meta.sources.every((source) => /^[a-f0-9]{64}$/.test(source.sha256)));
});

test("공식 800개 메뉴는 모든 지원 언어의 이름과 설명을 가진다", () => {
  for (const menu of kfoodCatalog.officialMenus) {
    for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW"] as const) {
      assert.ok(menu.translations[locale].name, `${menu.id} ${locale} 이름 누락`);
      assert.ok(menu.translations[locale].description, `${menu.id} ${locale} 설명 누락`);
    }
  }
});

test("육회는 AI 재번역 없이 공식 영어·일본어·중국어 표기를 반환한다", () => {
  const yukhoe = findOfficialKFoodByKoreanName("육회");
  assert.ok(yukhoe);
  assert.equal(yukhoe.translations.en.name, "Beef Tartare");
  assert.equal(yukhoe.translations.ja.name, "ユッケ");
  assert.equal(yukhoe.translations["zh-CN"].name, "生拌牛肉");
  assert.equal(yukhoe.translations["zh-TW"].name, "生拌牛肉");
});

test("일치 레시피만 공식 번역을 사용하고 미일치 레시피는 한국어로 폴백한다", () => {
  const official = searchKFoodCatalog({ kind: "recipe", locale: "en", query: "김치찌개", status: "official", limit: 10 });
  assert.ok(official.items.some((item) => item.name === "Kimchi Stew" && item.localizationStatus === "official"));

  const unmatched = searchKFoodCatalog({ kind: "recipe", locale: "ja", query: "나물비빔밥", status: "review-needed", limit: 10 });
  assert.equal(unmatched.items[0].name, "나물비빔밥");
  assert.equal(unmatched.items[0].fallbackLocale, "ko");
  assert.equal(unmatched.items[0].localizationStatus, "review-needed");
});

test("중국어 로케일 별칭과 외국어 검색을 정규화한다", () => {
  assert.equal(normalizeKFoodLocale("zh"), "zh-CN");
  assert.equal(normalizeKFoodLocale("zh_Hant"), "zh-TW");
  const result = searchKFoodCatalog({ locale: "ja", query: "Beef Tartare", limit: 5 });
  assert.equal(result.items[0].name, "ユッケ");
});
