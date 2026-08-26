import assert from "node:assert/strict";
import { after, test } from "node:test";

const databaseConfigured = Boolean(process.env.DATABASE_URL || process.env.PGHOST);

after(async () => {
  if (!databaseConfigured) return;
  const { closeDatabasePool } = await import("@/lib/db/pool");
  await closeDatabasePool();
});

test("메뉴젠 다국어 참고 API가 출처와 검토 상태를 노출한다", { skip: !databaseConfigured }, async (t) => {
  const { getReferenceTranslationCounts } = await import("@/lib/db/reference-translation-repository");
  const counts = await getReferenceTranslationCounts();
  if (counts.dishes === 0) {
    t.skip("메뉴젠 참조 데이터가 적재되지 않았습니다. npm run db:sync:references 후에 실행하세요.");
    return;
  }
  const { GET } = await import("@/app/api/kfood/references/route");
  const response = await GET(new Request("http://localhost/api/kfood/references?query=%EC%9C%A1%ED%9A%8C&locale=en&limit=5"));
  assert.equal(response.status, 200);
  const body = await response.json() as {
    locale: string;
    coverage: { dishes: number; dishTranslations: Record<string, number> };
    items: Array<{ name: string; nameKo: string; localizationStatus: string; source: string }>;
  };
  assert.equal(body.locale, "en");
  assert.equal(body.coverage.dishes, counts.dishes);
  assert.ok(body.coverage.dishTranslations.en > 0);
  assert.ok(body.items.some((item) => item.nameKo.includes("육회") && item.name !== "Six times"));
  assert.ok(body.items.every((item) => item.localizationStatus && item.source));

  const thymeResponse = await GET(new Request("http://localhost/api/kfood/references?query=%ED%83%80%EC%9E%84&locale=en&limit=3"));
  const thymeBody = await thymeResponse.json() as {
    items: Array<{ name: string; localizationStatus: string; source: string }>;
  };
  assert.ok(thymeBody.items.some((item) =>
    item.name === "Thyme" && item.localizationStatus === "auto-reviewed" && item.source === "curated"));
});
