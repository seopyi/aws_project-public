import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  allergenIdsFromText,
  c002MaterialAllergens,
  menuGenIngredientAllergens,
  normalizeReferenceName,
} from "@/lib/allergen-reference";
import { databasePoolConfig } from "@/lib/db/pool";
import { fetchC002Page } from "@/lib/integrations/mfds-c002";
import { fetchMenuGenPage, type MenuGenDish } from "@/lib/integrations/rda-menugen";

type Source = "rda-menugen" | "mfds-c002";
interface SyncRunState {
  id: number;
  received: number;
  upserted: number;
  total?: number;
}

function positiveInteger(value: string | undefined, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function optionalPositiveInteger(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${value}는 1 이상의 정수여야 합니다.`);
  return parsed;
}

function selectedSources(): Source[] {
  const sourceArgIndex = process.argv.indexOf("--source");
  const configured = sourceArgIndex >= 0 ? process.argv[sourceArgIndex + 1] : process.env.REFERENCE_SYNC_SOURCES ?? "all";
  if (configured === "all") return ["rda-menugen", "mfds-c002"];
  const sources = configured.split(",").map((item) => item.trim()).filter(Boolean);
  if (sources.some((item) => item !== "rda-menugen" && item !== "mfds-c002")) {
    throw new Error("--source는 all, rda-menugen, mfds-c002 중 하나여야 합니다.");
  }
  return [...new Set(sources)] as Source[];
}

function sourceKey(parts: Array<string | undefined>): string {
  return createHash("sha256").update(parts.map((item) => item ?? "").join("\u001f")).digest("hex");
}

async function withRetry<T>(label: string, operation: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        process.stdout.write(`${label} retry=${attempt}/${attempts - 1}\n`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
      }
    }
  }
  throw lastError;
}

async function startRun(client: PoolClient, source: Source): Promise<SyncRunState> {
  if (process.argv.includes("--resume") || process.env.REFERENCE_SYNC_RESUME?.trim().toLowerCase() === "true") {
    const previous = await client.query<{
      id: string | number;
      rows_received: number;
      rows_upserted: number;
      source_total: number | null;
    }>(`
      SELECT id, rows_received, rows_upserted, source_total
      FROM reference_sync_runs
      WHERE source = $1 AND status = 'failed'
      ORDER BY id DESC
      LIMIT 1
    `, [source]);
    if (previous.rows[0]) {
      await client.query(`
        UPDATE reference_sync_runs
        SET status = 'running', completed_at = NULL, error_message = NULL
        WHERE id = $1
      `, [previous.rows[0].id]);
      return {
        id: Number(previous.rows[0].id),
        received: previous.rows[0].rows_received,
        upserted: previous.rows[0].rows_upserted,
        ...(previous.rows[0].source_total === null ? {} : { total: previous.rows[0].source_total }),
      };
    }
  }
  const result = await client.query<{ id: string | number }>(`
    INSERT INTO reference_sync_runs(source, status) VALUES ($1, 'running') RETURNING id
  `, [source]);
  return { id: Number(result.rows[0].id), received: 0, upserted: 0 };
}

async function finishRun(
  client: PoolClient,
  id: number,
  status: "completed" | "failed",
  received: number,
  upserted: number,
  total?: number,
  error?: unknown,
): Promise<void> {
  await client.query(`
    UPDATE reference_sync_runs
    SET status = $2,
        completed_at = now(),
        rows_received = $3,
        rows_upserted = $4,
        source_total = $5,
        error_message = $6
    WHERE id = $1
  `, [id, status, received, upserted, total ?? null, error instanceof Error ? error.message.slice(0, 2000) : null]);
}

async function upsertMenuGenPage(client: PoolClient, runId: number, dishes: MenuGenDish[]): Promise<number> {
  let written = 0;
  await client.query("BEGIN");
  try {
    for (const dish of dishes) {
      const dishCode = dish.code?.trim() || `generated:${sourceKey([dish.name, dish.category])}`;
      await client.query(`
        INSERT INTO menugen_dishes(
          dish_code, name_ko, normalized_name, category, weight_grams, raw_payload, sync_run_id, source_updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
        ON CONFLICT (dish_code) DO UPDATE SET
          name_ko = EXCLUDED.name_ko,
          normalized_name = EXCLUDED.normalized_name,
          category = EXCLUDED.category,
          weight_grams = EXCLUDED.weight_grams,
          raw_payload = EXCLUDED.raw_payload,
          sync_run_id = EXCLUDED.sync_run_id,
          source_updated_at = now()
      `, [dishCode, dish.name, normalizeReferenceName(dish.name), dish.category ?? null,
        dish.weightGrams ?? null, JSON.stringify(dish), runId]);
      await client.query("DELETE FROM menugen_ingredients WHERE dish_code = $1", [dishCode]);
      for (const [index, ingredient] of dish.ingredients.entries()) {
        await client.query(`
          INSERT INTO menugen_ingredients(
            dish_code, sequence, ingredient_code, name_ko, name_en, normalized_name, weight_grams,
            allergen_info, allergen_ids, food_group, source_label, raw_payload, sync_run_id, source_updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11, $12::jsonb, $13, now())
        `, [dishCode, index + 1, ingredient.code ?? null, ingredient.name, ingredient.nameEn ?? null,
          normalizeReferenceName(ingredient.name), ingredient.weightGrams ?? null, ingredient.allergenInfo ?? null,
          menuGenIngredientAllergens(ingredient), ingredient.foodGroup ?? null, ingredient.source ?? null,
          JSON.stringify(ingredient), runId]);
        written += 1;
      }
      written += 1;
    }
    await client.query("COMMIT");
    return written;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function syncMenuGen(client: PoolClient, maxPages?: number): Promise<void> {
  const key = process.env.RDA_MENUGEN_API_KEY?.trim();
  if (!key) throw new Error("RDA_MENUGEN_API_KEY가 없어 메뉴젠 전체 적재를 시작할 수 없습니다.");
  const pageSize = positiveInteger(process.env.MENUGEN_SYNC_PAGE_SIZE, 20, 20);
  const concurrency = positiveInteger(process.env.REFERENCE_SYNC_CONCURRENCY, 4, 8);
  const run = await startRun(client, "rda-menugen");
  const runId = run.id;
  let received = run.received;
  let upserted = run.upserted;
  let total = run.total;
  try {
    const firstPage = Math.floor(received / pageSize) + 1;
    const first = await withRetry(`menuGen page=${firstPage}`, () => fetchMenuGenPage(key, firstPage, pageSize));
    if (!["00", "0", "200", "INFO-000"].includes(first.resultCode) && first.dishes.length === 0) {
      throw new Error(`메뉴젠 동기화 실패: ${first.resultCode} ${first.resultMessage}`);
    }
    total = first.totalCount;
    received += first.dishes.length;
    upserted += await upsertMenuGenPage(client, runId, first.dishes);
    const totalPages = total === undefined ? 1 : Math.ceil(total / pageSize);
    const targetPages = Math.min(totalPages, maxPages ?? totalPages);
    process.stdout.write(`menuGen page=${firstPage}/${targetPages} dishes=${received}/${total ?? "?"}\n`);
    for (let batchStart = firstPage + 1; batchStart <= targetPages; batchStart += concurrency) {
      const pages = Array.from({ length: Math.min(concurrency, targetPages - batchStart + 1) }, (_, index) => batchStart + index);
      const results = await Promise.all(pages.map((page) => withRetry(
        `menuGen page=${page}`,
        () => fetchMenuGenPage(key, page, pageSize),
      )));
      for (const [index, result] of results.entries()) {
        if (!["00", "0", "200", "INFO-000"].includes(result.resultCode) && result.dishes.length === 0) {
          throw new Error(`메뉴젠 ${pages[index]}페이지 실패: ${result.resultCode} ${result.resultMessage}`);
        }
        received += result.dishes.length;
        upserted += await upsertMenuGenPage(client, runId, result.dishes);
      }
      process.stdout.write(`menuGen page=${pages.at(-1)}/${targetPages} dishes=${received}/${total ?? "?"}\n`);
    }
    if (!maxPages && total !== undefined && received < total) {
      throw new Error(`메뉴젠 전체 동기화가 불완전합니다: ${received}/${total}`);
    }
    if (!maxPages) await client.query("DELETE FROM menugen_dishes WHERE sync_run_id <> $1", [runId]);
    await finishRun(client, runId, "completed", received, upserted, total);
  } catch (error) {
    await finishRun(client, runId, "failed", received, upserted, total, error);
    throw error;
  }
}

async function upsertC002Page(client: PoolClient, runId: number, rows: Awaited<ReturnType<typeof fetchC002Page>>["rows"]): Promise<number> {
  const relevantByKey = new Map<string, {
    key: string;
    row: Awaited<ReturnType<typeof fetchC002Page>>["rows"][number];
    allergen: ReturnType<typeof c002MaterialAllergens>[number];
  }>();
  for (const row of rows) for (const allergen of c002MaterialAllergens(row)) {
    const key = sourceKey([normalizeReferenceName(row.PRDLST_NM), allergen]);
    relevantByKey.set(key, { key, row, allergen });
  }
  const relevant = [...relevantByKey.values()];
  if (relevant.length === 0) return 0;
  await client.query("BEGIN");
  try {
    const columns = 15;
    const values: unknown[] = [];
    const placeholders = relevant.map(({ key, row, allergen }, rowIndex) => {
      // C002는 같은 제품·알레르겐에 제조보고 사례가 매우 많다. 판정에는 대표 보조 사례만 필요하므로
      // 제품과 알레르겐 조합별 최신 한 건으로 축약하고 원본 행은 raw_payload에 보존한다.
      values.push(key, row.PRDLST_REPORT_NO, row.PRDLST_NM, normalizeReferenceName(row.PRDLST_NM),
        row.RAWMTRL_NM, normalizeReferenceName(row.RAWMTRL_NM), row.RAWMTRL_ORDNO ?? null,
        [allergen], row.BSSH_NM ?? null, row.LCNS_NO ?? null, row.PRMS_DT ?? null,
        row.CHNG_DT ?? null, JSON.stringify(row), runId);
      const base = rowIndex * (columns - 1);
      return `(${Array.from({ length: columns - 1 }, (_, index) => `$${base + index + 1}`).join(",")}, now())`;
    });
    await client.query(`
      INSERT INTO mfds_c002_materials(
        source_key, report_no, product_name, normalized_product_name, raw_material_name,
        normalized_raw_material_name, raw_material_order, allergen_ids, business_name, license_no,
        permitted_at, changed_at, raw_payload, sync_run_id, source_updated_at
      ) VALUES ${placeholders.join(",")}
        ON CONFLICT (source_key) DO UPDATE SET
          report_no = EXCLUDED.report_no,
          product_name = EXCLUDED.product_name,
          normalized_product_name = EXCLUDED.normalized_product_name,
          raw_material_name = EXCLUDED.raw_material_name,
          normalized_raw_material_name = EXCLUDED.normalized_raw_material_name,
          raw_material_order = EXCLUDED.raw_material_order,
          allergen_ids = EXCLUDED.allergen_ids,
          business_name = EXCLUDED.business_name,
          license_no = EXCLUDED.license_no,
          permitted_at = EXCLUDED.permitted_at,
          changed_at = EXCLUDED.changed_at,
          raw_payload = EXCLUDED.raw_payload,
          sync_run_id = EXCLUDED.sync_run_id,
          source_updated_at = now()
    `, values);
    await client.query("COMMIT");
    return relevant.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function syncC002(client: PoolClient, maxPages?: number): Promise<void> {
  const key = process.env.MFDS_API_KEY?.trim();
  if (!key) throw new Error("MFDS_API_KEY가 없어 C002 전체 적재를 시작할 수 없습니다.");
  const pageSize = positiveInteger(process.env.C002_SYNC_PAGE_SIZE, 1000, 1000);
  const concurrency = positiveInteger(process.env.REFERENCE_SYNC_CONCURRENCY, 4, 8);
  const run = await startRun(client, "mfds-c002");
  const runId = run.id;
  let received = run.received;
  let upserted = run.upserted;
  let total = run.total;
  try {
    const firstPage = Math.floor(received / pageSize) + 1;
    const firstStart = (firstPage - 1) * pageSize + 1;
    const first = await withRetry(`c002 page=${firstPage}`, () => fetchC002Page(key, firstStart, firstStart + pageSize - 1));
    if (!["INFO-000", "INFO-200"].includes(first.code)) throw new Error(`C002 동기화 실패: ${first.code} ${first.message}`);
    total = first.totalCount;
    received += first.rows.length;
    upserted += await upsertC002Page(client, runId, first.rows);
    const totalPages = total === undefined ? 1 : Math.ceil(total / pageSize);
    const targetPages = Math.min(totalPages, maxPages ?? totalPages);
    process.stdout.write(`c002 page=${firstPage}/${targetPages} scanned=${received}/${total ?? "?"} stored=${upserted}\n`);
    for (let batchStart = firstPage + 1; batchStart <= targetPages; batchStart += concurrency) {
      const pages = Array.from({ length: Math.min(concurrency, targetPages - batchStart + 1) }, (_, index) => batchStart + index);
      const results = await Promise.all(pages.map((page) => {
        const start = (page - 1) * pageSize + 1;
        return withRetry(`c002 page=${page}`, () => fetchC002Page(key, start, start + pageSize - 1));
      }));
      for (const [index, result] of results.entries()) {
        if (!["INFO-000", "INFO-200"].includes(result.code)) throw new Error(`C002 ${pages[index]}페이지 실패: ${result.code} ${result.message}`);
        received += result.rows.length;
        upserted += await upsertC002Page(client, runId, result.rows);
      }
      process.stdout.write(`c002 page=${pages.at(-1)}/${targetPages} scanned=${received}/${total ?? "?"} stored=${upserted}\n`);
    }
    if (!maxPages && total !== undefined && received < total) {
      throw new Error(`C002 전체 동기화가 불완전합니다: ${received}/${total}`);
    }
    if (!maxPages) await client.query("DELETE FROM mfds_c002_materials WHERE sync_run_id <> $1", [runId]);
    await finishRun(client, runId, "completed", received, upserted, total);
  } catch (error) {
    await finishRun(client, runId, "failed", received, upserted, total, error);
    throw error;
  }
}

async function rebuildIngredientEvidence(client: PoolClient): Promise<number> {
  const ingredients = await client.query<{ name: string }>(`
    SELECT DISTINCT name FROM (
      SELECT name_ko AS name FROM recipe_ingredients
      UNION ALL SELECT name_ko FROM menugen_ingredients
      UNION ALL SELECT ingredient->>'name' FROM menus CROSS JOIN LATERAL jsonb_array_elements(ingredients) ingredient
      UNION ALL SELECT ingredient->>'name' FROM dish_knowledge CROSS JOIN LATERAL jsonb_array_elements(typical_ingredients) ingredient
    ) source_names
    WHERE name IS NOT NULL AND btrim(name) <> ''
  `);

  await client.query("BEGIN");
  try {
    await client.query("DELETE FROM ingredient_allergen_evidence");
    for (const row of ingredients.rows) {
      const key = normalizeReferenceName(row.name);
      for (const allergen of allergenIdsFromText(row.name)) {
        await client.query(`
          INSERT INTO ingredient_allergen_evidence(
            ingredient_key, ingredient_name, allergen_id, source, source_ref, detail, confidence
          ) VALUES ($1, $2, $3, 'taxonomy', $4, $5, 0.86)
          ON CONFLICT DO NOTHING
        `, [key, row.name, allergen, `taxonomy:${allergen}`, `${row.name} 명칭에서 식약처 알레르기 분류어를 확인`]);
      }
    }

    await client.query(`
      WITH ingredient_names AS (
        SELECT DISTINCT name, regexp_replace(lower(normalize(name, NFC)), '[[:space:]()\\[\\]{}·,._/-]+', '', 'g') AS ingredient_key
        FROM (
          SELECT name_ko AS name FROM recipe_ingredients
          UNION ALL SELECT name_ko FROM menugen_ingredients
          UNION ALL SELECT ingredient->>'name' FROM menus CROSS JOIN LATERAL jsonb_array_elements(ingredients) ingredient
          UNION ALL SELECT ingredient->>'name' FROM dish_knowledge CROSS JOIN LATERAL jsonb_array_elements(typical_ingredients) ingredient
        ) source_names
        WHERE name IS NOT NULL AND btrim(name) <> ''
      )
      INSERT INTO ingredient_allergen_evidence(
        ingredient_key, ingredient_name, allergen_id, source, source_ref, detail, confidence, observed_at
      )
      SELECT
        names.ingredient_key,
        names.name,
        allergen_id,
        'rda-menugen',
        ingredients.dish_code || ':' || ingredients.sequence,
        '메뉴젠 표준 재료 ' || ingredients.name_ko ||
          CASE WHEN ingredients.allergen_info IS NULL THEN '' ELSE ' · 알레르기 정보: ' || ingredients.allergen_info END,
        CASE WHEN ingredients.allergen_info IS NULL THEN 0.90 ELSE 0.95 END,
        ingredients.source_updated_at
      FROM ingredient_names names
      JOIN menugen_ingredients ingredients ON ingredients.normalized_name = names.ingredient_key
      CROSS JOIN LATERAL unnest(ingredients.allergen_ids) allergen_id
      ON CONFLICT DO NOTHING
    `);

    await client.query(`
      WITH ingredient_names AS (
        SELECT DISTINCT name, regexp_replace(lower(normalize(name, NFC)), '[[:space:]()\\[\\]{}·,._/-]+', '', 'g') AS ingredient_key
        FROM (
          SELECT name_ko AS name FROM recipe_ingredients
          UNION ALL SELECT name_ko FROM menugen_ingredients
          UNION ALL SELECT ingredient->>'name' FROM menus CROSS JOIN LATERAL jsonb_array_elements(ingredients) ingredient
          UNION ALL SELECT ingredient->>'name' FROM dish_knowledge CROSS JOIN LATERAL jsonb_array_elements(typical_ingredients) ingredient
        ) source_names
        WHERE name IS NOT NULL AND btrim(name) <> ''
      )
      INSERT INTO ingredient_allergen_evidence(
        ingredient_key, ingredient_name, allergen_id, source, source_ref, detail, confidence, observed_at
      )
      SELECT
        names.ingredient_key,
        names.name,
        allergen_id,
        'mfds-c002',
        materials.source_key,
        materials.product_name || ' 신고 원재료 사례 → ' || materials.raw_material_name,
        0.42,
        materials.source_updated_at
      FROM ingredient_names names
      JOIN mfds_c002_materials materials
        ON materials.normalized_product_name = names.ingredient_key
        OR (length(names.ingredient_key) >= 2 AND materials.normalized_product_name LIKE '%' || names.ingredient_key || '%')
      CROSS JOIN LATERAL unnest(materials.allergen_ids) allergen_id
      ON CONFLICT DO NOTHING
    `);
    const count = await client.query<{ count: number }>("SELECT count(*)::int AS count FROM ingredient_allergen_evidence");
    await client.query("COMMIT");
    return count.rows[0].count;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main(): Promise<void> {
  const sources = selectedSources();
  const maxPages = optionalPositiveInteger(process.env.REFERENCE_SYNC_MAX_PAGES);
  const mapOnly = process.argv.includes("--map-only");
  const pool = new Pool(databasePoolConfig());
  const client = await pool.connect();
  try {
    const errors: Error[] = [];
    if (!mapOnly && sources.includes("rda-menugen")) {
      try { await syncMenuGen(client, maxPages); } catch (error) {
        errors.push(error instanceof Error ? error : new Error(String(error)));
      }
    }
    if (!mapOnly && sources.includes("mfds-c002")) {
      try { await syncC002(client, maxPages); } catch (error) {
        errors.push(error instanceof Error ? error : new Error(String(error)));
      }
    }
    const evidence = await rebuildIngredientEvidence(client);
    process.stdout.write(`ingredient allergen evidence=${evidence}\n`);
    if (errors.length > 0) throw new AggregateError(errors, errors.map((error) => error.message).join(" | "));
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
