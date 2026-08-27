import assert from "node:assert/strict";
import { after, test } from "node:test";

const databaseConfigured = Boolean(process.env.DATABASE_URL || process.env.PGHOST);

after(async () => {
  if (!databaseConfigured) return;
  const { closeDatabasePool } = await import("@/lib/db/pool");
  await closeDatabasePool();
});

test("표준 PostgreSQL 스키마와 실제 카탈로그 행 수가 일치한다", { skip: !databaseConfigured }, async () => {
  const { getKFoodCatalogCounts } = await import("@/lib/db/catalog-repository");
  const { queryDatabase } = await import("@/lib/db/pool");
  assert.deepEqual(await getKFoodCatalogCounts(), {
    officialMenus: 800,
    translations: 4000,
    recipes: 537,
    ingredients: 5933,
  });
  const constraints = await queryDatabase<{ name: string }>(`
    SELECT indexname AS name FROM pg_indexes
    WHERE schemaname = current_schema()
      AND indexname IN ('questions_one_pending_per_menu_idx', 'place_reports_place_id_question_id_reporter_hash_key')
  `);
  assert.equal(constraints.rowCount, 2);
  const referenceTables = await queryDatabase<{ table_name: string }>(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name IN (
        'reference_sync_runs', 'menugen_dishes', 'menugen_ingredients',
        'mfds_c002_materials', 'ingredient_allergen_evidence',
        'menugen_dish_translations', 'ingredient_translations'
      )
  `);
  assert.equal(referenceTables.rowCount, 7);
  const seoulTourismTables = await queryDatabase<{ table_name: string }>(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name IN (
        'seoul_tourism_dataset_imports', 'seoul_tourism_restaurants',
        'seoul_tourism_menus', 'seoul_tourism_menu_dish_links'
      )
  `);
  assert.equal(seoulTourismTables.rowCount, 4);
  const versioningTables = await queryDatabase<{ table_name: string }>(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name IN ('menu_source_sync_runs', 'menu_source_items', 'menu_source_item_changes')
  `);
  assert.equal(versioningTables.rowCount, 3);
  const placeLinkTables = await queryDatabase<{ table_name: string }>(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name = 'place_data_links'
  `);
  assert.equal(placeLinkTables.rowCount, 1);
  const placeLinkIndexes = await queryDatabase<{ indexname: string }>(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = current_schema()
      AND indexname IN ('place_data_links_tourism_target_unique_idx', 'place_data_links_target_idx')
  `);
  assert.equal(placeLinkIndexes.rowCount, 2);
  const aliasColumn = await queryDatabase<{ column_name: string }>(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'dish_knowledge'
      AND column_name = 'normalized_aliases'
  `);
  assert.equal(aliasColumn.rowCount, 1);
  const localizedMenuColumn = await queryDatabase<{ column_name: string }>(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'menus'
      AND column_name = 'localized_descriptions'
  `);
  assert.equal(localizedMenuColumn.rowCount, 1);
});

test("장소 정확 링크는 멱등 저장되고 같은 카카오 장소의 다른 대상은 덮어쓰지 않는다", { skip: !databaseConfigured }, async () => {
  const { PlaceDataLinkConflictError, upsertExactPlaceDataLink } = await import("@/lib/db/place-data-link-repository");
  const { queryDatabase } = await import("@/lib/db/pool");
  const place = {
    id: "test-place-link-a-20260825", placeName: "도미노피자 테스트점", categoryName: "음식점 > 피자",
    phone: "", addressName: "서울 강남구", roadAddressName: "서울 강남구",
    longitude: 127, latitude: 37.5, placeUrl: "https://place.map.kakao.com/test", distanceMeters: 1,
  };
  try {
    const first = await upsertExactPlaceDataLink({
      place, targetType: "franchise-brand", targetId: "test-brand",
      matchMethod: "brand-alias-exact", matchSignals: ["test"], sourceDataVersion: "test-v1",
    });
    const second = await upsertExactPlaceDataLink({
      place: { ...place, phone: "02-0000-0000" }, targetType: "franchise-brand", targetId: "test-brand",
      matchMethod: "brand-alias-exact", matchSignals: ["test"], sourceDataVersion: "test-v1",
    });
    assert.equal(first.targetId, "test-brand");
    assert.equal(second.confirmedAt, first.confirmedAt);
    await assert.rejects(() => upsertExactPlaceDataLink({
      place, targetType: "franchise-brand", targetId: "different-brand",
      matchMethod: "brand-alias-exact", matchSignals: ["test-conflict"],
    }), PlaceDataLinkConflictError);
    const anotherBranch = await upsertExactPlaceDataLink({
      place: { ...place, id: "test-place-link-b-20260825" },
      targetType: "franchise-brand", targetId: "test-brand",
      matchMethod: "brand-alias-exact", matchSignals: ["test"],
    });
    assert.equal(anotherBranch.targetId, "test-brand");
  } finally {
    await queryDatabase("DELETE FROM place_data_links WHERE kakao_place_id = ANY($1::text[])", [[
      "test-place-link-a-20260825", "test-place-link-b-20260825",
    ]]);
  }
});

test("메뉴젠 번역은 공식·공공 출처와 폴백 상태를 함께 반환한다", { skip: !databaseConfigured }, async (t) => {
  const { getReferenceTranslationCounts, searchLocalizedMenuGenReferences } = await import("@/lib/db/reference-translation-repository");
  const counts = await getReferenceTranslationCounts();
  if (counts.dishes === 0) {
    t.skip("메뉴젠 참조 데이터가 적재되지 않았습니다. npm run db:sync:references 후에 실행하세요.");
    return;
  }
  assert.equal(counts.dishTranslations.ko, counts.dishes);
  assert.equal(counts.ingredientTranslations.en, counts.ingredients);

  const result = await searchLocalizedMenuGenReferences({ query: "육회", locale: "en", limit: 10 });
  assert.ok(result.items.length > 0);
  assert.ok(result.items.some((item) => item.name === "Beef Tartare" && item.localizationStatus === "official"));
  assert.ok(result.items.every((item) => item.ingredients.every((ingredient) => ingredient.name.length > 0)));
});

test("DB 레시피 조회는 공식 번역과 검토 필요 폴백을 구분한다", { skip: !databaseConfigured }, async () => {
  const { searchKFoodCatalogFromDatabase } = await import("@/lib/db/catalog-repository");
  const official = await searchKFoodCatalogFromDatabase({
    kind: "recipe", locale: "en", query: "김치찌개", status: "official", limit: 10,
  });
  assert.ok(official.items.some((item) => item.name === "Kimchi Stew" && item.localizationStatus === "official"));
  const unmatched = await searchKFoodCatalogFromDatabase({
    kind: "recipe", locale: "ja", query: "나물비빔밥", status: "review-needed", limit: 10,
  });
  assert.equal(unmatched.items[0].name, "나물비빔밥");
  assert.equal(unmatched.items[0].fallbackLocale, "ko");
});

test("질문 답변과 메뉴 검증 갱신이 한 PostgreSQL 트랜잭션으로 반영된다", { skip: !databaseConfigured }, async () => {
  const store = await import("@/lib/store");
  await store.resetDemo();
  const question = await store.createQuestion("tteokbokki");
  const samePending = await store.createQuestion("tteokbokki");
  assert.equal(samePending.id, question.id);
  const answered = await store.answerQuestion(question.id, true);
  assert.equal(answered.status, "answered");
  assert.equal(answered.answer, true);
  const menu = await store.getMenu("tteokbokki");
  assert.equal(menu?.verifiedBy, "홍길동 사장님");
  assert.ok(menu?.ingredients.some((ingredient) => ingredient.name === "어묵"));
});

test("촬영 메뉴는 사용자 확인 전에는 미연결이고 확인 뒤에만 카카오 장소 ID로 묶인다", { skip: !databaseConfigured }, async () => {
  const store = await import("@/lib/store");
  const observation = await store.saveLiveScan([{
    id: "scan-db-place-link-test",
    storeId: "seoul-table",
    name: "봉골레 파스타",
    nameEn: "Vongole Pasta",
    price: 16000,
    category: "파스타",
    description: "",
    localizedDescriptions: { ko: "조개를 넣은 파스타", en: "Pasta with clams" },
    emoji: "🍝",
    spiceLevel: 0,
    ingredients: [],
    crossContact: [],
  }], [], { nameText: "오후의 파스타", phoneText: "02-123-4567" });
  assert.equal(observation.placeLinkStatus, "unlinked");
  assert.equal(observation.restaurantHints?.nameText, "오후의 파스타");
  assert.equal(observation.menus[0].storeId, `scan:${observation.id}`);
  const reloadedMenu = await store.getMenu("scan-db-place-link-test");
  assert.deepEqual(reloadedMenu?.localizedDescriptions, { ko: "조개를 넣은 파스타", en: "Pasta with clams" });

  await store.recordScanPlaceCandidate(observation.id, {
    id: "kakao-place-123",
    placeName: "오후의 파스타",
    categoryName: "음식점 > 양식 > 이탈리안",
    addressName: "서울 강남구",
    roadAddressName: "서울 강남구 테헤란로 1",
    distanceMeters: 30,
    placeUrl: "https://place.map.kakao.com/kakao-place-123",
  });
  const confirmed = await store.resolveScanPlaceCandidate(observation.id, "confirm");
  assert.equal(confirmed.placeLinkStatus, "confirmed");
  assert.equal(confirmed.confirmedPlace?.id, "kakao-place-123");
  assert.equal(confirmed.menus[0].storeId, "kakao:kakao-place-123");
  assert.equal((await store.getMenu("scan-db-place-link-test"))?.storeId, "kakao:kakao-place-123");

  await store.saveLiveScan([{
    ...observation.menus[0],
    id: "scan-db-next-unlinked-test",
    name: "김치찌개",
    nameEn: "Kimchi Stew",
  }], []);
  assert.equal((await store.getMenu("scan-db-place-link-test"))?.storeId, "kakao:kakao-place-123");
});
