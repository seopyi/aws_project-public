import type { C002Row } from "@/data/fixtures/c002";
import { normalizeReferenceName } from "@/lib/allergen-reference";
import { DatabaseConfigError, queryDatabase } from "@/lib/db/pool";
import type { MenuGenDish } from "@/lib/integrations/rda-menugen";
import type { Allergen, EvidenceSource } from "@/lib/types";

interface StoredLookup<T> {
  available: boolean;
  items: T[];
  checkedAt: string;
  message: string;
}

interface MenuGenDishRow {
  dish_code: string;
  name_ko: string;
  category: string | null;
  weight_grams: string | number | null;
  source_updated_at: Date;
  ingredients: Array<{
    code?: string;
    name: string;
    nameEn?: string;
    weightGrams?: number;
    allergenInfo?: string;
    foodGroup?: string;
    source?: string;
  }>;
}

interface C002StoredRow extends C002Row {
  source_updated_at: Date;
}

export interface StoredIngredientEvidence {
  ingredient: string;
  allergen: Allergen;
  source: Extract<EvidenceSource, "rda-menugen" | "mfds-c002">;
  detail: string;
  confidence: number;
  observedAt: string;
}

function databaseUnavailable(error: unknown): boolean {
  return error instanceof DatabaseConfigError
    || (typeof error === "object" && error !== null && "code" in error
      && ["42P01", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT"].includes(String(error.code)));
}

function numberOrUndefined(value: string | number | null): number | undefined {
  if (value === null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function lookupStoredMenuGen(dishName: string): Promise<StoredLookup<MenuGenDish>> {
  const checkedAt = new Date().toISOString();
  const normalized = normalizeReferenceName(dishName);
  if (!normalized) return { available: true, items: [], checkedAt, message: "빈 음식명" };
  try {
    const result = await queryDatabase<MenuGenDishRow>(`
      SELECT
        d.dish_code,
        d.name_ko,
        d.category,
        d.weight_grams,
        d.source_updated_at,
        COALESCE(ingredients.items, '[]'::jsonb) AS ingredients
      FROM menugen_dishes d
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'code', i.ingredient_code,
          'name', i.name_ko,
          'nameEn', i.name_en,
          'weightGrams', i.weight_grams,
          'allergenInfo', i.allergen_info,
          'foodGroup', i.food_group,
          'source', i.source_label
        )) ORDER BY i.sequence) AS items
        FROM menugen_ingredients i
        WHERE i.dish_code = d.dish_code
      ) ingredients ON true
      WHERE d.normalized_name = $1
        OR d.normalized_name LIKE '%' || $1 || '%'
        OR $1 LIKE '%' || d.normalized_name || '%'
      ORDER BY CASE WHEN d.normalized_name = $1 THEN 0 ELSE 1 END, d.name_ko
      LIMIT 10
    `, [normalized]);
    return {
      available: true,
      items: result.rows.map((row) => ({
        code: row.dish_code,
        name: row.name_ko,
        ...(row.category ? { category: row.category } : {}),
        ...(numberOrUndefined(row.weight_grams) === undefined ? {} : { weightGrams: numberOrUndefined(row.weight_grams) }),
        ingredients: row.ingredients,
      })),
      checkedAt,
      message: `PostgreSQL 메뉴젠 스냅샷 ${result.rowCount}건`,
    };
  } catch (error) {
    if (!databaseUnavailable(error)) throw error;
    return { available: false, items: [], checkedAt, message: "메뉴젠 DB 스냅샷을 사용할 수 없습니다." };
  }
}

export async function lookupStoredC002(terms: string[]): Promise<StoredLookup<C002Row>> {
  const checkedAt = new Date().toISOString();
  const normalized = [...new Set(terms.map(normalizeReferenceName).filter(Boolean))].slice(0, 4);
  if (normalized.length === 0) return { available: true, items: [], checkedAt, message: "빈 검색어" };
  try {
    const result = await queryDatabase<C002StoredRow>(`
      SELECT
        license_no AS "LCNS_NO",
        business_name AS "BSSH_NM",
        report_no AS "PRDLST_REPORT_NO",
        permitted_at AS "PRMS_DT",
        product_name AS "PRDLST_NM",
        raw_material_name AS "RAWMTRL_NM",
        raw_material_order AS "RAWMTRL_ORDNO",
        changed_at AS "CHNG_DT",
        source_updated_at
      FROM mfds_c002_materials
      WHERE normalized_product_name = ANY($1::text[])
        OR EXISTS (
          SELECT 1 FROM unnest($1::text[]) AS term
          WHERE length(term) >= 2
            AND (normalized_product_name LIKE '%' || term || '%' OR term LIKE '%' || normalized_product_name || '%')
        )
      ORDER BY source_updated_at DESC, report_no, raw_material_order NULLS LAST
      LIMIT 120
    `, [normalized]);
    return {
      available: true,
      items: result.rows.map(({ source_updated_at: _sourceUpdatedAt, ...row }) => row),
      checkedAt,
      message: `PostgreSQL C002 스냅샷 ${result.rowCount}건`,
    };
  } catch (error) {
    if (!databaseUnavailable(error)) throw error;
    return { available: false, items: [], checkedAt, message: "C002 DB 스냅샷을 사용할 수 없습니다." };
  }
}

export interface StoredMenuGenIngredientFact {
  /** 요청에 사용한 정규화 키. 호출부가 원본 재료명과 다시 맞춘다. */
  ingredientKey: string;
  nameKo: string;
  allergens: Allergen[];
  allergenInfo?: string;
  dishCode: string;
  observedAt: string;
}

/**
 * 메뉴젠 표준 재료를 정규화명 정확 일치로 조회한다.
 * `ingredient_allergen_evidence`와 달리 알레르겐이 하나도 없는 재료도 행으로 돌아오므로,
 * 호출부가 "DB에 있고 알레르겐이 없음"과 "DB가 모르는 재료"를 구분할 수 있다.
 */
export async function lookupStoredMenuGenIngredients(ingredients: string[]): Promise<StoredMenuGenIngredientFact[]> {
  const keys = [...new Set(ingredients.map(normalizeReferenceName).filter(Boolean))].slice(0, 40);
  if (keys.length === 0) return [];
  try {
    const result = await queryDatabase<{
      normalized_name: string;
      name_ko: string;
      allergen_ids: Allergen[] | null;
      allergen_info: string | null;
      dish_code: string;
      source_updated_at: Date;
    }>(`
      SELECT DISTINCT ON (normalized_name)
        normalized_name, name_ko, allergen_ids, allergen_info, dish_code, source_updated_at
      FROM menugen_ingredients
      WHERE normalized_name = ANY($1::text[])
      ORDER BY normalized_name, coalesce(array_length(allergen_ids, 1), 0) DESC, source_updated_at DESC
    `, [keys]);
    return result.rows.map((row) => ({
      ingredientKey: row.normalized_name,
      nameKo: row.name_ko,
      allergens: [...new Set(row.allergen_ids ?? [])],
      ...(row.allergen_info ? { allergenInfo: row.allergen_info } : {}),
      dishCode: row.dish_code,
      observedAt: row.source_updated_at.toISOString(),
    }));
  } catch (error) {
    if (!databaseUnavailable(error)) throw error;
    return [];
  }
}

export async function lookupStoredIngredientEvidence(ingredients: string[]): Promise<StoredIngredientEvidence[]> {
  const names = [...new Map(ingredients.map((name) => [normalizeReferenceName(name), name])).entries()]
    .filter(([key]) => Boolean(key));
  if (names.length === 0) return [];
  try {
    const result = await queryDatabase<{
      ingredient_key: string;
      allergen_id: Allergen;
      source: "rda-menugen" | "mfds-c002" | "taxonomy";
      detail: string;
      confidence: string | number;
      observed_at: Date;
    }>(`
      SELECT ingredient_key, allergen_id, source, detail, confidence, observed_at
      FROM ingredient_allergen_evidence
      WHERE ingredient_key = ANY($1::text[])
        AND source IN ('rda-menugen', 'mfds-c002')
      ORDER BY confidence DESC, source
    `, [names.map(([key]) => key)]);
    const originalByKey = new Map(names);
    return result.rows.map((row) => ({
      ingredient: originalByKey.get(row.ingredient_key) ?? row.ingredient_key,
      allergen: row.allergen_id,
      source: row.source as "rda-menugen" | "mfds-c002",
      detail: row.detail,
      confidence: Number(row.confidence),
      observedAt: row.observed_at.toISOString(),
    }));
  } catch (error) {
    if (!databaseUnavailable(error)) throw error;
    return [];
  }
}

export async function getAllergenReferenceCounts(): Promise<{
  menuGenDishes: number;
  menuGenIngredients: number;
  c002Materials: number;
  ingredientEvidence: number;
}> {
  const result = await queryDatabase<{
    menugen_dishes: number;
    menugen_ingredients: number;
    c002_materials: number;
    ingredient_evidence: number;
  }>(`
    SELECT
      (SELECT count(*)::int FROM menugen_dishes) AS menugen_dishes,
      (SELECT count(*)::int FROM menugen_ingredients) AS menugen_ingredients,
      (SELECT count(*)::int FROM mfds_c002_materials) AS c002_materials,
      (SELECT count(*)::int FROM ingredient_allergen_evidence) AS ingredient_evidence
  `);
  const row = result.rows[0];
  return {
    menuGenDishes: row.menugen_dishes,
    menuGenIngredients: row.menugen_ingredients,
    c002Materials: row.c002_materials,
    ingredientEvidence: row.ingredient_evidence,
  };
}
