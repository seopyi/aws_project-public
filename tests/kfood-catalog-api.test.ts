import assert from "node:assert/strict";
import { after, test } from "node:test";

const databaseConfigured = Boolean(process.env.DATABASE_URL || process.env.PGHOST);

after(async () => {
  if (!databaseConfigured) return;
  const { closeDatabasePool } = await import("@/lib/db/pool");
  await closeDatabasePool();
});

test("다국어 카탈로그 API가 PostgreSQL의 공식 번역 출처를 반환한다", { skip: !databaseConfigured }, async () => {
  const { GET } = await import("@/app/api/kfood/catalog/route");
  const response = await GET(new Request("http://localhost/api/kfood/catalog?query=%EC%9C%A1%ED%9A%8C&locale=en&limit=5"));
  assert.equal(response.status, 200);
  const body = await response.json() as {
    locale: string;
    supportedLocales: string[];
    catalog: { officialMenuCount: number };
    items: { name: string; localizationStatus: string; sourceLabel: string }[];
  };
  assert.equal(body.locale, "en");
  assert.deepEqual(body.supportedLocales, ["ko", "en", "ja", "zh-CN", "zh-TW"]);
  assert.equal(body.catalog.officialMenuCount, 800);
  assert.equal(body.items[0].name, "Beef Tartare");
  assert.equal(body.items[0].localizationStatus, "official");
  assert.match(body.items[0].sourceLabel, /한식진흥원/);
});
