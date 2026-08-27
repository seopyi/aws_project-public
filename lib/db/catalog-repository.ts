import { queryDatabase } from "@/lib/db/pool";
import {
  type KFoodCatalogSearchOptions,
  type LocalizedKFoodCatalogItem,
} from "@/lib/kfood-catalog-core";
import { normalizeFoodText } from "@/lib/food-text";
import type { KFoodCatalog, KFoodRecipeIngredient, KFoodRecipeRecord } from "@/lib/types";

interface CatalogMetaRow {
  meta: KFoodCatalog["meta"];
}

interface OfficialRow {
  id: string;
  name: string;
  name_ko: string;
  description: string;
  category: string;
  romanization: string;
  total: number;
}

interface RecipeRow {
  id: string;
  name_ko: string;
  summary_ko: string;
  localized_name: string | null;
  localized_description: string | null;
  cuisine: string;
  dish_type: string;
  cooking_time_minutes: number | null;
  calories_kcal: number | null;
  servings: number | null;
  difficulty: string;
  ingredient_category: string | null;
  estimated_cost_krw: number | null;
  official_menu_id: string | null;
  translation_status: "official" | "review-needed";
  romanization: string | null;
  ingredients: KFoodRecipeIngredient[];
  total: number;
}

export async function getKFoodCatalogMeta(): Promise<KFoodCatalog["meta"]> {
  const result = await queryDatabase<CatalogMetaRow>("SELECT meta FROM catalog_imports WHERE id = $1", ["kfood-catalog"]);
  if (!result.rows[0]) throw new Error("KFOOD_CATALOG_NOT_SEEDED");
  return result.rows[0].meta;
}

export async function getKFoodCatalogCounts(): Promise<{
  officialMenus: number;
  translations: number;
  recipes: number;
  ingredients: number;
}> {
  const result = await queryDatabase<{
    official_menus: number;
    translations: number;
    recipes: number;
    ingredients: number;
  }>(`
    SELECT
      (SELECT count(*)::int FROM official_menus) AS official_menus,
      (SELECT count(*)::int FROM menu_translations) AS translations,
      (SELECT count(*)::int FROM recipes) AS recipes,
      (SELECT count(*)::int FROM recipe_ingredients) AS ingredients
  `);
  const row = result.rows[0];
  return {
    officialMenus: row.official_menus,
    translations: row.translations,
    recipes: row.recipes,
    ingredients: row.ingredients,
  };
}

async function searchOfficial(options: KFoodCatalogSearchOptions): Promise<{ total: number; items: LocalizedKFoodCatalogItem[] }> {
  const locale = options.locale ?? "ko";
  const query = normalizeFoodText((options.query ?? "").slice(0, 100));
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 20)));
  const result = await queryDatabase<OfficialRow>(`
    SELECT
      om.id,
      localized.name,
      korean.name AS name_ko,
      localized.description,
      om.category,
      om.romanization,
      (count(*) OVER())::int AS total
    FROM official_menus om
    JOIN menu_translations localized ON localized.menu_id = om.id AND localized.locale = $1
    JOIN menu_translations korean ON korean.menu_id = om.id AND korean.locale = 'ko'
    WHERE $2 = '' OR om.search_text LIKE '%' || $2 || '%'
    ORDER BY
      CASE
        WHEN EXISTS (SELECT 1 FROM menu_translations exact_name WHERE exact_name.menu_id = om.id AND exact_name.search_name = $2) THEN 0
        WHEN EXISTS (SELECT 1 FROM menu_translations prefix_name WHERE prefix_name.menu_id = om.id AND prefix_name.search_name LIKE $2 || '%') THEN 1
        ELSE 2
      END,
      om.id
    LIMIT $3
  `, [locale, query, limit]);
  return {
    total: result.rows[0]?.total ?? 0,
    items: result.rows.map((row) => ({
      id: row.id,
      kind: "official",
      name: row.name,
      nameKo: row.name_ko,
      description: row.description,
      locale,
      localizationStatus: "official",
      sourceLabel: "한식진흥원 한식메뉴 외국어표기 길라잡이 800선",
      category: row.category,
      romanization: row.romanization,
    })),
  };
}

function compactRecipe(row: RecipeRow): LocalizedKFoodCatalogItem["recipe"] {
  const recipe: NonNullable<LocalizedKFoodCatalogItem["recipe"]> = {
    id: row.id,
    cuisine: row.cuisine,
    dishType: row.dish_type,
    difficulty: row.difficulty,
    ingredients: row.ingredients,
    ingredientLocale: "ko",
  };
  if (row.cooking_time_minutes !== null) recipe.cookingTimeMinutes = row.cooking_time_minutes;
  if (row.calories_kcal !== null) recipe.caloriesKcal = row.calories_kcal;
  if (row.servings !== null) recipe.servings = row.servings;
  if (row.ingredient_category !== null) recipe.ingredientCategory = row.ingredient_category;
  if (row.estimated_cost_krw !== null) recipe.estimatedCostKrw = row.estimated_cost_krw;
  if (row.official_menu_id !== null) recipe.officialMenuId = row.official_menu_id;
  return recipe;
}

async function searchRecipes(options: KFoodCatalogSearchOptions): Promise<{ total: number; items: LocalizedKFoodCatalogItem[] }> {
  const locale = options.locale ?? "ko";
  const query = normalizeFoodText((options.query ?? "").slice(0, 100));
  const status = options.status ?? "all";
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 20)));
  const result = await queryDatabase<RecipeRow>(`
    SELECT
      r.id,
      r.name_ko,
      r.summary_ko,
      localized.name AS localized_name,
      localized.description AS localized_description,
      r.cuisine,
      r.dish_type,
      r.cooking_time_minutes,
      r.calories_kcal,
      r.servings,
      r.difficulty,
      r.ingredient_category,
      r.estimated_cost_krw,
      r.official_menu_id,
      r.translation_status,
      om.romanization,
      COALESCE(ingredients.items, '[]'::jsonb) AS ingredients,
      (count(*) OVER())::int AS total
    FROM recipes r
    LEFT JOIN official_menus om ON om.id = r.official_menu_id
    LEFT JOIN menu_translations localized ON localized.menu_id = r.official_menu_id AND localized.locale = $1
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'sequence', ri.sequence,
        'nameKo', ri.name_ko,
        'quantity', ri.quantity,
        'roleCode', ri.role_code,
        'role', ri.role
      )) ORDER BY ri.sequence) AS items
      FROM recipe_ingredients ri
      WHERE ri.recipe_id = r.id
    ) ingredients ON true
    WHERE ($2 = 'all' OR r.translation_status = $2)
      AND ($3 = '' OR r.search_text LIKE '%' || $3 || '%')
    ORDER BY r.id
    LIMIT $4
  `, [locale, status, query, limit]);

  return {
    total: result.rows[0]?.total ?? 0,
    items: result.rows.map((row) => {
      const localized = locale !== "ko" && row.localized_name && row.localized_description;
      return {
        id: row.id,
        kind: "recipe",
        name: localized ? row.localized_name! : row.name_ko,
        nameKo: row.name_ko,
        description: localized ? row.localized_description! : row.summary_ko,
        locale,
        ...(locale !== "ko" && !localized ? { fallbackLocale: "ko" as const } : {}),
        localizationStatus: locale === "ko" ? "source" : localized ? "official" : "review-needed",
        sourceLabel: localized
          ? "한식진흥원 공식 외국어 표기와 정확 일치"
          : "농림수산식품교육문화정보원 정제 레시피 원문",
        category: row.dish_type,
        ...(row.romanization ? { romanization: row.romanization } : {}),
        recipe: compactRecipe(row),
      };
    }),
  };
}

export function searchKFoodCatalogFromDatabase(
  options: KFoodCatalogSearchOptions = {},
): Promise<{ total: number; items: LocalizedKFoodCatalogItem[] }> {
  return options.kind === "recipe" ? searchRecipes(options) : searchOfficial(options);
}
