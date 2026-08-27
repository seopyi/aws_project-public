import rawCatalog from "@/data/generated/kfood-catalog.json";
import {
  KFOOD_LOCALES,
  normalizeKFoodLocale,
  type KFoodCatalogKind,
  type KFoodCatalogSearchOptions,
  type LocalizedKFoodCatalogItem,
} from "@/lib/kfood-catalog-core";
import { normalizeFoodText } from "@/lib/food-text";
import type {
  KFoodCatalog,
  KFoodLocale,
  KFoodOfficialMenu,
  KFoodRecipeRecord,
} from "@/lib/types";

export {
  KFOOD_LOCALES,
  normalizeKFoodLocale,
  type KFoodCatalogKind,
  type LocalizedKFoodCatalogItem,
} from "@/lib/kfood-catalog-core";
export const kfoodCatalog = rawCatalog as unknown as KFoodCatalog;

const officialById = new Map(kfoodCatalog.officialMenus.map((menu) => [menu.id, menu]));

function searchable(value: string): string {
  return normalizeFoodText(value);
}

function officialSearchText(menu: KFoodOfficialMenu): string {
  return searchable([
    menu.category,
    menu.romanization,
    ...KFOOD_LOCALES.flatMap((locale) => [menu.translations[locale].name, menu.translations[locale].description]),
  ].join(" "));
}

function officialMatchRank(menu: KFoodOfficialMenu, query: string): number {
  if (!query) return 0;
  const names = KFOOD_LOCALES.map((locale) => searchable(menu.translations[locale].name));
  if (names.some((name) => name === query) || searchable(menu.romanization) === query) return 0;
  if (names.some((name) => name.startsWith(query))) return 1;
  return 2;
}

function recipeSearchText(recipe: KFoodRecipeRecord): string {
  const official = recipe.officialMenuId ? officialById.get(recipe.officialMenuId) : undefined;
  return searchable([
    recipe.nameKo,
    recipe.summaryKo,
    recipe.cuisine,
    recipe.dishType,
    ...recipe.ingredients.map((ingredient) => ingredient.nameKo),
    ...(official ? KFOOD_LOCALES.map((locale) => official.translations[locale].name) : []),
  ].join(" "));
}

function localizeOfficial(menu: KFoodOfficialMenu, locale: KFoodLocale): LocalizedKFoodCatalogItem {
  const content = menu.translations[locale];
  return {
    id: menu.id,
    kind: "official",
    name: content.name,
    nameKo: menu.translations.ko.name,
    description: content.description,
    locale,
    localizationStatus: "official",
    sourceLabel: "한식진흥원 한식메뉴 외국어표기 길라잡이 800선",
    category: menu.category,
    romanization: menu.romanization,
  };
}

function localizeRecipe(recipe: KFoodRecipeRecord, locale: KFoodLocale): LocalizedKFoodCatalogItem {
  const official = recipe.officialMenuId ? officialById.get(recipe.officialMenuId) : undefined;
  const localized = locale !== "ko" && official ? official.translations[locale] : undefined;
  const { nameKo: _nameKo, summaryKo: _summaryKo, translationStatus: _translationStatus, officialMenuId, ...recipeDetails } = recipe;
  return {
    id: recipe.id,
    kind: "recipe",
    name: localized?.name ?? recipe.nameKo,
    nameKo: recipe.nameKo,
    description: localized?.description ?? recipe.summaryKo,
    locale,
    ...(locale !== "ko" && !localized ? { fallbackLocale: "ko" as const } : {}),
    localizationStatus: locale === "ko" ? "source" : localized ? "official" : "review-needed",
    sourceLabel: localized
      ? "한식진흥원 공식 외국어 표기와 정확 일치"
      : "농림수산식품교육문화정보원 정제 레시피 원문",
    category: recipe.dishType,
    romanization: official?.romanization,
    recipe: { ...recipeDetails, ...(officialMenuId ? { officialMenuId } : {}), ingredientLocale: "ko" },
  };
}

export function searchKFoodCatalog(options: KFoodCatalogSearchOptions = {}): { total: number; items: LocalizedKFoodCatalogItem[] } {
  const kind = options.kind ?? "official";
  const locale = options.locale ?? "ko";
  const query = searchable((options.query ?? "").slice(0, 100));
  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 20)));

  if (kind === "official") {
    const matches = query
      ? kfoodCatalog.officialMenus
        .filter((menu) => officialSearchText(menu).includes(query))
        .sort((a, b) => officialMatchRank(a, query) - officialMatchRank(b, query))
      : kfoodCatalog.officialMenus;
    return { total: matches.length, items: matches.slice(0, limit).map((menu) => localizeOfficial(menu, locale)) };
  }

  const status = options.status ?? "all";
  const matches = kfoodCatalog.recipes.filter((recipe) => {
    if (status !== "all" && recipe.translationStatus !== status) return false;
    return !query || recipeSearchText(recipe).includes(query);
  });
  return { total: matches.length, items: matches.slice(0, limit).map((recipe) => localizeRecipe(recipe, locale)) };
}

export function findOfficialKFoodByKoreanName(nameKo: string): KFoodOfficialMenu | undefined {
  const target = searchable(nameKo);
  return kfoodCatalog.officialMenus.find((menu) => searchable(menu.translations.ko.name) === target);
}
