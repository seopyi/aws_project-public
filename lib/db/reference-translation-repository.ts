import { normalizeReferenceName } from "@/lib/allergen-reference";
import { queryDatabase } from "@/lib/db/pool";
import type { KFoodLocale } from "@/lib/types";

export type ReferenceLocalizationStatus = "official" | "source" | "auto-reviewed" | "review-needed" | "fallback";

export interface LocalizedReferenceIngredient {
  sequence: number;
  name: string;
  nameKo: string;
  locale: KFoodLocale;
  fallbackLocale?: "en" | "ko";
  localizationStatus: ReferenceLocalizationStatus;
  source: string;
  allergenIds: string[];
}

export interface LocalizedMenuGenReference {
  dishCode: string;
  name: string;
  nameKo: string;
  description?: string;
  locale: KFoodLocale;
  fallbackLocale?: "en" | "ko";
  localizationStatus: ReferenceLocalizationStatus;
  source: string;
  confidence: number;
  validationFlags: string[];
  category?: string;
  ingredients: LocalizedReferenceIngredient[];
}

interface ReferenceDishRow {
  dish_code: string;
  name: string;
  name_ko: string;
  description: string | null;
  resolved_locale: KFoodLocale;
  quality_status: "official" | "source" | "auto-reviewed" | "review-needed" | null;
  source: string | null;
  confidence: string | number | null;
  validation_flags: string[] | null;
  category: string | null;
  ingredients: Array<{
    sequence: number;
    name: string;
    nameKo: string;
    resolvedLocale: KFoodLocale;
    qualityStatus: "official" | "source" | "auto-reviewed" | "review-needed" | null;
    source: string | null;
    allergenIds: string[];
  }>;
  total: number;
}

function localizationStatus(
  quality: ReferenceDishRow["quality_status"],
  resolvedLocale: KFoodLocale,
  requestedLocale: KFoodLocale,
): ReferenceLocalizationStatus {
  if (resolvedLocale !== requestedLocale) return "fallback";
  if (quality === "official") return "official";
  if (quality === "auto-reviewed") return "auto-reviewed";
  if (quality === "review-needed") return "review-needed";
  return "source";
}

export async function getReferenceTranslationCounts(): Promise<{
  dishes: number;
  dishTranslations: Record<KFoodLocale, number>;
  ingredients: number;
  ingredientTranslations: Record<KFoodLocale, number>;
  reviewNeeded: number;
}> {
  const result = await queryDatabase<{
    dishes: number;
    ingredients: number;
    dish_counts: Record<KFoodLocale, number>;
    ingredient_counts: Record<KFoodLocale, number>;
    review_needed: number;
  }>(`
    SELECT
      (SELECT count(*)::int FROM menugen_dishes) AS dishes,
      (SELECT count(DISTINCT normalized_name)::int FROM menugen_ingredients) AS ingredients,
      (SELECT COALESCE(jsonb_object_agg(locale, count), '{}'::jsonb) FROM (
        SELECT locale, count(*)::int AS count FROM menugen_dish_translations GROUP BY locale
      ) counts) AS dish_counts,
      (SELECT COALESCE(jsonb_object_agg(locale, count), '{}'::jsonb) FROM (
        SELECT locale, count(*)::int AS count FROM ingredient_translations GROUP BY locale
      ) counts) AS ingredient_counts,
      ((SELECT count(*) FROM menugen_dish_translations WHERE quality_status = 'review-needed')
        + (SELECT count(*) FROM ingredient_translations WHERE quality_status = 'review-needed'))::int AS review_needed
  `);
  const row = result.rows[0];
  const empty = { ko: 0, en: 0, ja: 0, "zh-CN": 0, "zh-TW": 0 };
  return {
    dishes: row.dishes,
    dishTranslations: { ...empty, ...row.dish_counts },
    ingredients: row.ingredients,
    ingredientTranslations: { ...empty, ...row.ingredient_counts },
    reviewNeeded: row.review_needed,
  };
}

export async function searchLocalizedMenuGenReferences(options: {
  query?: string;
  locale?: KFoodLocale;
  limit?: number;
} = {}): Promise<{ total: number; items: LocalizedMenuGenReference[] }> {
  const locale = options.locale ?? "ko";
  const query = normalizeReferenceName((options.query ?? "").slice(0, 100));
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 20)));
  const result = await queryDatabase<ReferenceDishRow>(`
    SELECT
      d.dish_code,
      COALESCE(localized.name, english.name, korean.name, d.name_ko) AS name,
      d.name_ko,
      COALESCE(localized.description, english.description, korean.description) AS description,
      CASE
        WHEN localized.name IS NOT NULL THEN $1
        WHEN english.name IS NOT NULL THEN 'en'
        ELSE 'ko'
      END AS resolved_locale,
      COALESCE(localized.quality_status, english.quality_status, korean.quality_status) AS quality_status,
      COALESCE(localized.source, english.source, korean.source) AS source,
      COALESCE(localized.confidence, english.confidence, korean.confidence, 0) AS confidence,
      COALESCE(localized.validation_flags, english.validation_flags, korean.validation_flags, '{}') AS validation_flags,
      d.category,
      COALESCE(ingredients.items, '[]'::jsonb) AS ingredients,
      (count(*) OVER())::int AS total
    FROM menugen_dishes d
    LEFT JOIN menugen_dish_translations localized
      ON localized.dish_code = d.dish_code AND localized.locale = $1
    LEFT JOIN menugen_dish_translations english
      ON english.dish_code = d.dish_code AND english.locale = 'en'
    LEFT JOIN menugen_dish_translations korean
      ON korean.dish_code = d.dish_code AND korean.locale = 'ko'
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'sequence', i.sequence,
        'name', COALESCE(it_local.name, it_en.name, it_ko.name, i.name_ko),
        'nameKo', i.name_ko,
        'resolvedLocale', CASE
          WHEN it_local.name IS NOT NULL THEN $1
          WHEN it_en.name IS NOT NULL THEN 'en'
          ELSE 'ko'
        END,
        'qualityStatus', COALESCE(it_local.quality_status, it_en.quality_status, it_ko.quality_status),
        'source', COALESCE(it_local.source, it_en.source, it_ko.source),
        'allergenIds', i.allergen_ids
      ) ORDER BY i.sequence) AS items
      FROM menugen_ingredients i
      LEFT JOIN ingredient_translations it_local
        ON it_local.ingredient_key = i.normalized_name AND it_local.locale = $1
      LEFT JOIN ingredient_translations it_en
        ON it_en.ingredient_key = i.normalized_name AND it_en.locale = 'en'
      LEFT JOIN ingredient_translations it_ko
        ON it_ko.ingredient_key = i.normalized_name AND it_ko.locale = 'ko'
      WHERE i.dish_code = d.dish_code
    ) ingredients ON true
    WHERE $2 = ''
      OR d.normalized_name LIKE '%' || $2 || '%'
      OR EXISTS (
        SELECT 1 FROM menugen_dish_translations searched
        WHERE searched.dish_code = d.dish_code AND searched.search_name LIKE '%' || $2 || '%'
      )
    ORDER BY
      CASE WHEN d.normalized_name = $2 THEN 0 ELSE 1 END,
      d.name_ko,
      d.dish_code
    LIMIT $3
  `, [locale, query, limit]);

  return {
    total: result.rows[0]?.total ?? 0,
    items: result.rows.map((row) => ({
      dishCode: row.dish_code,
      name: row.name,
      nameKo: row.name_ko,
      ...(row.description ? { description: row.description } : {}),
      locale,
      ...(row.resolved_locale === locale ? {} : { fallbackLocale: row.resolved_locale as "en" | "ko" }),
      localizationStatus: localizationStatus(row.quality_status, row.resolved_locale, locale),
      source: row.source ?? "rda-menugen",
      confidence: Number(row.confidence),
      validationFlags: row.validation_flags ?? [],
      ...(row.category ? { category: row.category } : {}),
      ingredients: row.ingredients.map((ingredient) => ({
        sequence: ingredient.sequence,
        name: ingredient.name,
        nameKo: ingredient.nameKo,
        locale,
        ...(ingredient.resolvedLocale === locale ? {} : { fallbackLocale: ingredient.resolvedLocale as "en" | "ko" }),
        localizationStatus: localizationStatus(ingredient.qualityStatus, ingredient.resolvedLocale, locale),
        source: ingredient.source ?? "rda-menugen",
        allergenIds: ingredient.allergenIds,
      })),
    })),
  };
}
