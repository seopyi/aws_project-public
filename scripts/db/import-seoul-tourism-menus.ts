import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse";
import { Pool, type PoolClient } from "pg";
import { normalizeReferenceName } from "@/lib/allergen-reference";
import { databasePoolConfig } from "@/lib/db/pool";

const DATASET_KEY = "seoul-tourism-menu-explanation-2022";
const SOURCE_NAME = "서울관광재단 다국어 메뉴 설명 정보";
const DEFAULT_SOURCE_VERSION = "2023-01-11";
const SOURCE_URL = "https://www.data.go.kr/data/15097004/fileData.do";
const BATCH_SIZE = 1_000;
const IMPORT_LOCK_ID = 761348214;

const LOCALES = ["ko", "en", "ja", "zh_cn", "zh_tw"] as const;
type LocaleKey = (typeof LOCALES)[number];

const SOURCE_FILES: Record<LocaleKey, string> = {
  ko: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_KOREAN.csv",
  en: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_ENG.csv",
  ja: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_JPNSE.csv",
  zh_cn: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_CHCHR.csv",
  zh_tw: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_TAIWAN.csv",
};

interface CsvRow {
  "메뉴(ID)"?: string;
  "메뉴명"?: string;
  "메뉴설명(MENU_EXPLN)"?: string;
  "메뉴카테고리대분류명"?: string;
  "메뉴카테고리소분류명"?: string;
  "식당(ID)"?: string;
  "식당명"?: string;
  "지역명"?: string;
  "지점명"?: string;
}

interface SourceStream {
  locale: LocaleKey;
  fileName: string;
  iterator: AsyncIterator<CsvRow>;
  digest: () => string;
}

interface QualityCount {
  missingNames: number;
  missingDescriptions: number;
  missingMajorCategories: number;
  missingMinorCategories: number;
}

type JsonRecord = Record<string, string | number | null>;

const MENU_COLUMNS: Array<[string, string]> = [
  ["source_menu_id", "text"], ["source_restaurant_id", "text"], ["source_row_number", "integer"],
  ...LOCALES.map((locale) => [`name_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`search_name_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`description_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`category_major_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`category_minor_${locale}`, "text"] as [string, string]),
  ["source_import_id", "bigint"],
];

const RESTAURANT_COLUMNS: Array<[string, string]> = [
  ["source_restaurant_id", "text"],
  ...LOCALES.map((locale) => [`name_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`search_name_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`region_${locale}`, "text"] as [string, string]),
  ...LOCALES.map((locale) => [`branch_${locale}`, "text"] as [string, string]),
  ["source_import_id", "bigint"],
];

function sourceDirectory(): string {
  const argumentIndex = process.argv.indexOf("--source-dir");
  const configured = argumentIndex >= 0
    ? process.argv[argumentIndex + 1]
    : process.env.SEOUL_MENU_TRANSLATION_DIR ?? process.argv[2];
  if (!configured?.trim()) {
    throw new Error("--source-dir 또는 SEOUL_MENU_TRANSLATION_DIR에 CSV 5개가 있는 폴더를 지정해 주세요.");
  }
  return path.resolve(configured.trim());
}

function sourceVersion(): string {
  const argumentIndex = process.argv.indexOf("--source-version");
  return argumentIndex >= 0 && process.argv[argumentIndex + 1]?.trim()
    ? process.argv[argumentIndex + 1].trim()
    : DEFAULT_SOURCE_VERSION;
}

function value(row: CsvRow, key: keyof CsvRow): string | null {
  const normalized = row[key]?.normalize("NFC").trim();
  return normalized || null;
}

function openSource(locale: LocaleKey, directory: string): SourceStream {
  const fileName = SOURCE_FILES[locale];
  const filePath = path.join(directory, fileName);
  const hash = createHash("sha256");
  const input = createReadStream(filePath);
  input.on("data", (chunk: string | Buffer) => { hash.update(chunk); });
  const records = input.pipe(parse({
    columns: true,
    bom: true,
    relax_column_count: false,
    skip_empty_lines: true,
  }));
  return {
    locale,
    fileName,
    iterator: records[Symbol.asyncIterator]() as AsyncIterator<CsvRow>,
    digest: () => hash.digest("hex"),
  };
}

function assertSame(values: Array<string | null>, label: string, rowNumber: number): string {
  if (values.some((item) => !item)) {
    throw new Error(`${rowNumber}행 ${label} 누락: ${JSON.stringify(values)}`);
  }
  const first = values[0]!;
  if (values.some((item) => item !== first)) {
    throw new Error(`${rowNumber}행 언어 파일 간 ${label} 불일치: ${JSON.stringify(values)}`);
  }
  return first;
}

function mergeRestaurant(
  restaurants: Map<string, JsonRecord>,
  restaurantId: string,
  rows: CsvRow[],
  importId: number,
  rowNumber: number,
): void {
  const incoming: JsonRecord = { source_restaurant_id: restaurantId, source_import_id: importId };
  LOCALES.forEach((locale, index) => {
    const name = value(rows[index], "식당명");
    incoming[`name_${locale}`] = name;
    incoming[`search_name_${locale}`] = name ? normalizeReferenceName(name) : null;
    incoming[`region_${locale}`] = value(rows[index], "지역명");
    incoming[`branch_${locale}`] = value(rows[index], "지점명");
  });
  if (!incoming.name_ko) throw new Error(`${rowNumber}행 한국어 식당명 누락: ${restaurantId}`);

  const current = restaurants.get(restaurantId);
  if (!current) {
    restaurants.set(restaurantId, incoming);
    return;
  }
  for (const [key, nextValue] of Object.entries(incoming)) {
    if (key === "source_import_id" || nextValue === null) continue;
    const currentValue = current[key];
    if (currentValue === null) current[key] = nextValue;
    else if (currentValue !== nextValue) {
      throw new Error(`${rowNumber}행 식당 ${restaurantId}의 ${key} 값이 행마다 다릅니다: ${currentValue} / ${nextValue}`);
    }
  }
}

async function insertJsonBatch(
  client: PoolClient,
  table: "seoul_tourism_menus" | "seoul_tourism_restaurants",
  columns: Array<[string, string]>,
  rows: JsonRecord[],
): Promise<void> {
  if (!rows.length) return;
  const names = columns.map(([name]) => name);
  const recordDefinition = columns.map(([name, type]) => `${name} ${type}`).join(", ");
  await client.query(`
    INSERT INTO ${table} (${names.join(", ")})
    SELECT ${names.join(", ")}
    FROM jsonb_to_recordset($1::jsonb) AS source(${recordDefinition})
  `, [JSON.stringify(rows)]);
}

async function createImport(client: PoolClient, version: string): Promise<number> {
  const result = await client.query<{ id: string }>(`
    INSERT INTO seoul_tourism_dataset_imports(dataset_key, source_name, source_version, status)
    VALUES ($1, $2, $3, 'running')
    RETURNING id
  `, [DATASET_KEY, SOURCE_NAME, version]);
  return Number(result.rows[0].id);
}

async function main(): Promise<void> {
  const directory = sourceDirectory();
  await Promise.all(LOCALES.map((locale) => access(path.join(directory, SOURCE_FILES[locale]))));

  const pool = new Pool(databasePoolConfig());
  const client = await pool.connect();
  let importId: number | undefined;
  try {
    await client.query("SELECT pg_advisory_lock($1)", [IMPORT_LOCK_ID]);
    importId = await createImport(client, sourceVersion());
    await client.query("BEGIN");
    await client.query("SET CONSTRAINTS ALL DEFERRED");
    await client.query(`TRUNCATE TABLE
      seoul_tourism_menu_dish_links,
      seoul_tourism_menus,
      seoul_tourism_restaurants
    `);

    const streams = LOCALES.map((locale) => openSource(locale, directory));
    const restaurants = new Map<string, JsonRecord>();
    const quality = Object.fromEntries(LOCALES.map((locale) => [locale, {
      missingNames: 0,
      missingDescriptions: 0,
      missingMajorCategories: 0,
      missingMinorCategories: 0,
    }])) as Record<LocaleKey, QualityCount>;
    let menuBatch: JsonRecord[] = [];
    let rowNumber = 0;

    while (true) {
      const next = await Promise.all(streams.map((stream) => stream.iterator.next()));
      if (next.every((item) => item.done)) break;
      if (next.some((item) => item.done)) {
        throw new Error(`언어 파일의 행 수가 다릅니다. 마지막 완전 일치 행: ${rowNumber}`);
      }
      rowNumber += 1;
      const rows = next.map((item) => item.value as CsvRow);
      const menuId = assertSame(rows.map((row) => value(row, "메뉴(ID)")), "메뉴 ID", rowNumber);
      const restaurantId = assertSame(rows.map((row) => value(row, "식당(ID)")), "식당 ID", rowNumber);
      mergeRestaurant(restaurants, restaurantId, rows, importId, rowNumber);

      const record: JsonRecord = {
        source_menu_id: menuId,
        source_restaurant_id: restaurantId,
        source_row_number: rowNumber,
        source_import_id: importId,
      };
      LOCALES.forEach((locale, index) => {
        const row = rows[index];
        const name = value(row, "메뉴명");
        const description = value(row, "메뉴설명(MENU_EXPLN)");
        const categoryMajor = value(row, "메뉴카테고리대분류명");
        const categoryMinor = value(row, "메뉴카테고리소분류명");
        if (!name) quality[locale].missingNames += 1;
        if (!description) quality[locale].missingDescriptions += 1;
        if (!categoryMajor) quality[locale].missingMajorCategories += 1;
        if (!categoryMinor) quality[locale].missingMinorCategories += 1;
        record[`name_${locale}`] = name;
        record[`search_name_${locale}`] = name ? normalizeReferenceName(name) : null;
        record[`description_${locale}`] = description;
        record[`category_major_${locale}`] = categoryMajor;
        record[`category_minor_${locale}`] = categoryMinor;
      });
      if (!record.name_ko) throw new Error(`${rowNumber}행 한국어 메뉴명 누락: ${menuId}`);
      menuBatch.push(record);
      if (menuBatch.length >= BATCH_SIZE) {
        await insertJsonBatch(client, "seoul_tourism_menus", MENU_COLUMNS, menuBatch);
        menuBatch = [];
      }
      if (rowNumber % 100_000 === 0) process.stdout.write(`menus streamed=${rowNumber}\n`);
    }
    await insertJsonBatch(client, "seoul_tourism_menus", MENU_COLUMNS, menuBatch);

    const restaurantRows = [...restaurants.values()];
    for (let offset = 0; offset < restaurantRows.length; offset += BATCH_SIZE) {
      await insertJsonBatch(
        client,
        "seoul_tourism_restaurants",
        RESTAURANT_COLUMNS,
        restaurantRows.slice(offset, offset + BATCH_SIZE),
      );
    }

    const linkResult = await client.query(`
      INSERT INTO seoul_tourism_menu_dish_links(
        source_menu_id, dish_code, match_method, evidence_scope
      )
      SELECT menu.source_menu_id, dish.dish_code,
        'normalized-name-exact', 'generic-dish-reference-only'
      FROM seoul_tourism_menus menu
      JOIN menugen_dishes dish ON dish.normalized_name = menu.search_name_ko
      ON CONFLICT DO NOTHING
    `);

    const sourceFiles = Object.fromEntries(streams.map((stream) => [stream.locale, {
      fileName: stream.fileName,
      sha256: stream.digest(),
    }]));
    const localeRowCounts = Object.fromEntries(LOCALES.map((locale) => [locale, rowNumber]));
    await client.query(`
      UPDATE seoul_tourism_dataset_imports SET
        status = 'completed', source_files = $2::jsonb, locale_row_counts = $3::jsonb,
        quality_summary = $4::jsonb, restaurant_count = $5, menu_count = $6,
        reference_link_count = $7, completed_at = clock_timestamp()
      WHERE id = $1
    `, [importId, JSON.stringify(sourceFiles), JSON.stringify(localeRowCounts), JSON.stringify(quality),
      restaurants.size, rowNumber, linkResult.rowCount ?? 0]);
    await client.query("COMMIT");

    const manifest = {
      datasetKey: DATASET_KEY,
      sourceName: SOURCE_NAME,
      sourceUrl: SOURCE_URL,
      sourceVersion: sourceVersion(),
      importedAt: new Date().toISOString(),
      databaseImportId: importId,
      files: sourceFiles,
      localeRowCounts,
      restaurantCount: restaurants.size,
      menuCount: rowNumber,
      referenceLinkCount: linkResult.rowCount ?? 0,
      quality,
      safetyBoundary: "메뉴 설명과 일반 음식명 연결은 참고 정보이며 특정 식당의 전체 재료·교차접촉·알레르기 안전을 보증하지 않습니다.",
    };
    const manifestDirectory = path.resolve(process.cwd(), "data/generated");
    await mkdir(manifestDirectory, { recursive: true });
    await writeFile(
      path.join(manifestDirectory, "seoul-tourism-menu-dataset-manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
    process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (importId !== undefined) {
      const message = error instanceof Error ? error.message : String(error);
      await client.query(`
        UPDATE seoul_tourism_dataset_imports
        SET status = 'failed', completed_at = clock_timestamp(), error_message = $2
        WHERE id = $1
      `, [importId, message.slice(0, 4_000)]).catch(() => undefined);
    }
    throw error;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [IMPORT_LOCK_ID]).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
