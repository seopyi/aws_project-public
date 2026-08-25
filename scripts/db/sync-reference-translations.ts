import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse";
import { Pool, type PoolClient } from "pg";
import { normalizeReferenceName } from "@/lib/allergen-reference";
import { databasePoolConfig } from "@/lib/db/pool";
import {
  chooseTranslationCandidate,
  translationValidationFlags,
  type TranslationCandidate,
} from "@/lib/reference-translation";
import type { KFoodLocale } from "@/lib/types";

const SEOUL_FILES: Record<Exclude<KFoodLocale, "ko"> | "ko", string> = {
  ko: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_KOREAN.csv",
  en: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_ENG.csv",
  ja: "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_JPNSE.csv",
  "zh-CN": "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_CHCHR.csv",
  "zh-TW": "DATAGO_SEOUL_2022.MENU_EXPLN_INFO_TAIWAN.csv",
};

interface CsvRow {
  "메뉴(ID)"?: string;
  "메뉴명"?: string;
  "메뉴설명(MENU_EXPLN)"?: string;
}

interface DishRow {
  dish_code: string;
  name_ko: string;
  normalized_name: string;
}

interface DishTranslationRow {
  dishCode: string;
  locale: KFoodLocale;
  name: string;
  description?: string;
  source: "rda-menugen" | "kfood-guide-800" | "seoul-tourism" | "curated";
  qualityStatus: "official" | "source" | "auto-reviewed" | "review-needed";
  sourceRef: string;
  candidateCount: number;
  confidence: number;
  validationFlags: string[];
  sourceDigest?: string;
}

const CURATED_DISH_TRANSLATIONS: Record<string, Partial<Record<Exclude<KFoodLocale, "ko">, string>>> = {
  "타임": {
    en: "Thyme",
    ja: "タイム（香草）",
    "zh-CN": "百里香",
    "zh-TW": "百里香",
  },
  "영계백숙": {
    en: "Young Chicken Baeksuk (Whole Chicken Soup)",
    ja: "若鶏のペクスク",
    "zh-CN": "韩式清炖童子鸡",
    "zh-TW": "韓式清燉嫩雞",
  },
};

interface IngredientSourceRow {
  normalized_name: string;
  name_ko: string;
  name_en: string | null;
  occurrences: number;
}

function sourceDirectory(): string {
  const argumentIndex = process.argv.indexOf("--source-dir");
  const configured = argumentIndex >= 0
    ? process.argv[argumentIndex + 1]
    : process.env.SEOUL_MENU_TRANSLATION_DIR ?? process.argv[2];
  if (!configured?.trim()) {
    throw new Error("--source-dir 또는 SEOUL_MENU_TRANSLATION_DIR에 서울관광재단 CSV 폴더를 지정해 주세요.");
  }
  return path.resolve(configured.trim());
}

async function readCsv(
  filePath: string,
  onRow: (row: CsvRow) => void,
): Promise<{ digest: string; rows: number }> {
  await access(filePath);
  const hash = createHash("sha256");
  const input = createReadStream(filePath);
  input.on("data", (chunk: string | Buffer) => { hash.update(chunk); });
  const records = input.pipe(parse({ columns: true, bom: true, relax_column_count: true, skip_empty_lines: true }));
  let rows = 0;
  for await (const row of records) {
    rows += 1;
    onRow(row as CsvRow);
  }
  return { digest: hash.digest("hex"), rows };
}

function candidateKey(name: string, description?: string): string {
  return `${name.trim()}\u001f${description?.trim() ?? ""}`;
}

function addCandidate(
  candidates: Map<string, Map<string, TranslationCandidate>>,
  dishKey: string,
  name: string,
  description: string | undefined,
  sourceRef: string,
): void {
  const byValue = candidates.get(dishKey) ?? new Map<string, TranslationCandidate>();
  const key = candidateKey(name, description);
  const current = byValue.get(key);
  if (current) current.count += 1;
  else byValue.set(key, { name: name.trim(), description: description?.trim() || undefined, count: 1, sourceRef });
  candidates.set(dishKey, byValue);
}

async function insertDishTranslations(client: PoolClient, rows: DishTranslationRow[]): Promise<void> {
  const batchSize = 500;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const values: unknown[] = [];
    const placeholders = batch.map((row, index) => {
      const base = index * 12;
      values.push(
        row.dishCode, row.locale, row.name, row.description ?? null, normalizeReferenceName(row.name),
        row.source, row.qualityStatus, row.sourceRef, row.candidateCount, row.confidence,
        row.validationFlags, row.sourceDigest ?? null,
      );
      return `(${Array.from({ length: 12 }, (_, column) => `$${base + column + 1}`).join(",")}, now())`;
    });
    await client.query(`
      INSERT INTO menugen_dish_translations(
        dish_code, locale, name, description, search_name, source, quality_status, source_ref,
        candidate_count, confidence, validation_flags, source_digest, updated_at
      ) VALUES ${placeholders.join(",")}
      ON CONFLICT (dish_code, locale) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        search_name = EXCLUDED.search_name,
        source = EXCLUDED.source,
        quality_status = EXCLUDED.quality_status,
        source_ref = EXCLUDED.source_ref,
        candidate_count = EXCLUDED.candidate_count,
        confidence = EXCLUDED.confidence,
        validation_flags = EXCLUDED.validation_flags,
        source_digest = EXCLUDED.source_digest,
        updated_at = now()
    `, values);
  }
}

async function rebuildDishTranslations(client: PoolClient, directory: string): Promise<{
  dishes: number;
  publicSourceNames: number;
  translations: number;
  reviewed: number;
}> {
  const dishes = (await client.query<DishRow>(
    "SELECT dish_code, name_ko, normalized_name FROM menugen_dishes ORDER BY dish_code",
  )).rows;
  const dishCodesByName = new Map<string, string[]>();
  for (const dish of dishes) {
    const codes = dishCodesByName.get(dish.normalized_name) ?? [];
    codes.push(dish.dish_code);
    dishCodesByName.set(dish.normalized_name, codes);
  }

  const menuIdToDishName = new Map<string, string>();
  const koreanPath = path.join(directory, SEOUL_FILES.ko);
  const koreanSource = await readCsv(koreanPath, (row) => {
    const menuId = row["메뉴(ID)"]?.trim();
    const dishKey = normalizeReferenceName(row["메뉴명"] ?? "");
    if (menuId && dishCodesByName.has(dishKey)) menuIdToDishName.set(menuId, dishKey);
  });
  process.stdout.write(`seoul locale=ko rows=${koreanSource.rows} matchedIds=${menuIdToDishName.size}\n`);

  const byDishLocale = new Map<string, DishTranslationRow>();
  for (const dish of dishes) {
    byDishLocale.set(`${dish.dish_code}\u001fko`, {
      dishCode: dish.dish_code,
      locale: "ko",
      name: dish.name_ko,
      source: "rda-menugen",
      qualityStatus: "source",
      sourceRef: dish.dish_code,
      candidateCount: 1,
      confidence: 1,
      validationFlags: [],
    });
  }

  for (const locale of ["en", "ja", "zh-CN", "zh-TW"] as const) {
    const candidates = new Map<string, Map<string, TranslationCandidate>>();
    const source = await readCsv(path.join(directory, SEOUL_FILES[locale]), (row) => {
      const menuId = row["메뉴(ID)"]?.trim();
      const dishKey = menuId ? menuIdToDishName.get(menuId) : undefined;
      const name = row["메뉴명"]?.trim();
      if (dishKey && menuId && name) {
        addCandidate(candidates, dishKey, name, row["메뉴설명(MENU_EXPLN)"], `seoul-menu:${menuId}`);
      }
    });
    for (const [dishKey, byValue] of candidates) {
      const chosen = chooseTranslationCandidate([...byValue.values()]);
      if (!chosen) continue;
      const sourceNameKo = dishes.find((dish) => dish.normalized_name === dishKey)?.name_ko ?? dishKey;
      const flags = translationValidationFlags(
        sourceNameKo,
        chosen.candidate.name,
        locale,
        chosen.candidateCount,
        chosen.confidence,
      );
      const qualityStatus = flags.some((flag) =>
        ["empty-name", "numeric-only", "contains-korean", "low-source-agreement", "known-food-mismatch"].includes(flag))
        ? "review-needed" as const
        : "source" as const;
      for (const dishCode of dishCodesByName.get(dishKey) ?? []) {
        byDishLocale.set(`${dishCode}\u001f${locale}`, {
          dishCode,
          locale,
          name: chosen.candidate.name,
          description: chosen.candidate.description,
          source: "seoul-tourism",
          qualityStatus,
          sourceRef: chosen.candidate.sourceRef,
          candidateCount: chosen.candidateCount,
          confidence: Math.min(0.95, chosen.confidence),
          validationFlags: flags,
          sourceDigest: source.digest,
        });
      }
    }
    process.stdout.write(`seoul locale=${locale} rows=${source.rows} matchedNames=${candidates.size}\n`);
  }

  const official = await client.query<{
    dish_code: string;
    locale: KFoodLocale;
    name: string;
    description: string;
    menu_id: string;
  }>(`
    SELECT DISTINCT ON (d.dish_code, localized.locale)
      d.dish_code, localized.locale, localized.name, localized.description, om.id AS menu_id
    FROM menugen_dishes d
    JOIN menu_translations korean ON korean.locale = 'ko' AND korean.search_name = d.normalized_name
    JOIN official_menus om ON om.id = korean.menu_id
    JOIN menu_translations localized ON localized.menu_id = om.id
    ORDER BY d.dish_code, localized.locale, om.id
  `);
  for (const row of official.rows) {
    byDishLocale.set(`${row.dish_code}\u001f${row.locale}`, {
      dishCode: row.dish_code,
      locale: row.locale,
      name: row.name,
      description: row.description,
      source: "kfood-guide-800",
      qualityStatus: "official",
      sourceRef: row.menu_id,
      candidateCount: 1,
      confidence: 1,
      validationFlags: [],
    });
  }

  for (const [nameKo, translations] of Object.entries(CURATED_DISH_TRANSLATIONS)) {
    const dishKey = normalizeReferenceName(nameKo);
    for (const [locale, name] of Object.entries(translations) as Array<[Exclude<KFoodLocale, "ko">, string]>) {
      for (const dishCode of dishCodesByName.get(dishKey) ?? []) {
        const key = `${dishCode}\u001f${locale}`;
        if (byDishLocale.get(key)?.qualityStatus === "official") continue;
        byDishLocale.set(key, {
          dishCode,
          locale,
          name,
          source: "curated",
          qualityStatus: "auto-reviewed",
          sourceRef: "curated-glossary:v1",
          candidateCount: 1,
          confidence: 0.9,
          validationFlags: [],
        });
      }
    }
  }

  const rows = [...byDishLocale.values()];
  await client.query("DELETE FROM menugen_dish_translations WHERE source IN ('rda-menugen', 'kfood-guide-800', 'seoul-tourism', 'curated')");
  await insertDishTranslations(client, rows);
  return {
    dishes: dishes.length,
    publicSourceNames: new Set(menuIdToDishName.values()).size,
    translations: rows.length,
    reviewed: rows.filter((row) => row.qualityStatus === "review-needed").length,
  };
}

async function rebuildIngredientTranslations(client: PoolClient): Promise<{ ingredients: number; translations: number; reviewed: number }> {
  const sourceRows = (await client.query<IngredientSourceRow>(`
    SELECT normalized_name, name_ko, NULLIF(btrim(name_en), '') AS name_en, count(*)::int AS occurrences
    FROM menugen_ingredients
    GROUP BY normalized_name, name_ko, NULLIF(btrim(name_en), '')
    ORDER BY normalized_name, occurrences DESC, name_ko
  `)).rows;
  const grouped = new Map<string, IngredientSourceRow[]>();
  for (const row of sourceRows) {
    const rows = grouped.get(row.normalized_name) ?? [];
    rows.push(row);
    grouped.set(row.normalized_name, rows);
  }
  const translations: Array<{
    key: string;
    locale: "ko" | "en";
    nameKo: string;
    name: string;
    status: "source" | "review-needed";
    candidateCount: number;
    confidence: number;
    flags: string[];
  }> = [];
  for (const [key, rows] of grouped) {
    const korean = chooseTranslationCandidate(rows.map((row) => ({
      name: row.name_ko, count: row.occurrences, sourceRef: key,
    })));
    if (!korean) continue;
    translations.push({
      key, locale: "ko", nameKo: korean.candidate.name, name: korean.candidate.name, status: "source",
      candidateCount: korean.candidateCount, confidence: korean.confidence, flags: [],
    });
    const english = chooseTranslationCandidate(rows.filter((row) => row.name_en).map((row) => ({
      name: row.name_en!, count: row.occurrences, sourceRef: key,
    })));
    if (!english) continue;
    const flags = translationValidationFlags(korean.candidate.name, english.candidate.name, "en", english.candidateCount, english.confidence);
    const status = flags.some((flag) => ["empty-name", "numeric-only", "contains-korean", "low-source-agreement"].includes(flag))
      ? "review-needed" as const : "source" as const;
    translations.push({
      key, locale: "en", nameKo: korean.candidate.name, name: english.candidate.name, status,
      candidateCount: english.candidateCount, confidence: Math.min(0.95, english.confidence), flags,
    });
  }

  await client.query("DELETE FROM ingredient_translations WHERE source = 'rda-menugen'");
  const batchSize = 500;
  for (let offset = 0; offset < translations.length; offset += batchSize) {
    const batch = translations.slice(offset, offset + batchSize);
    const values: unknown[] = [];
    const placeholders = batch.map((row, index) => {
      const base = index * 10;
      values.push(row.key, row.locale, row.nameKo, row.name, normalizeReferenceName(row.name), "rda-menugen",
        row.status, row.candidateCount, row.confidence, row.flags);
      return `(${Array.from({ length: 10 }, (_, column) => `$${base + column + 1}`).join(",")}, now())`;
    });
    await client.query(`
      INSERT INTO ingredient_translations(
        ingredient_key, locale, name_ko, name, search_name, source, quality_status,
        candidate_count, confidence, validation_flags, updated_at
      ) VALUES ${placeholders.join(",")}
      ON CONFLICT (ingredient_key, locale) DO UPDATE SET
        name_ko = EXCLUDED.name_ko, name = EXCLUDED.name, search_name = EXCLUDED.search_name,
        source = EXCLUDED.source, quality_status = EXCLUDED.quality_status,
        candidate_count = EXCLUDED.candidate_count, confidence = EXCLUDED.confidence,
        validation_flags = EXCLUDED.validation_flags, updated_at = now()
    `, values);
  }
  return {
    ingredients: grouped.size,
    translations: translations.length,
    reviewed: translations.filter((row) => row.status === "review-needed").length,
  };
}

async function main(): Promise<void> {
  const directory = sourceDirectory();
  const pool = new Pool(databasePoolConfig());
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const dishes = await rebuildDishTranslations(client, directory);
    const ingredients = await rebuildIngredientTranslations(client);
    await client.query("COMMIT");
    process.stdout.write(`${JSON.stringify({ dishes, ingredients }, null, 2)}\n`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
