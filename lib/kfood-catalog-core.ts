import type { KFoodLocale, KFoodLocalizationStatus, KFoodRecipeRecord } from "@/lib/types";

export const KFOOD_LOCALES: KFoodLocale[] = ["ko", "en", "ja", "zh-CN", "zh-TW"];

export function searchableKFoodText(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function normalizeKFoodLocale(value: unknown): KFoodLocale {
  const locale = typeof value === "string" ? value.trim().toLowerCase().replace("_", "-") : "";
  if (locale === "en" || locale.startsWith("en-")) return "en";
  if (locale === "ja" || locale.startsWith("ja-")) return "ja";
  if (locale === "zh-tw" || locale === "zh-hk" || locale === "zh-hant") return "zh-TW";
  if (locale === "zh" || locale === "zh-cn" || locale === "zh-sg" || locale === "zh-hans") return "zh-CN";
  return "ko";
}

export type KFoodCatalogKind = "official" | "recipe";

export interface LocalizedKFoodCatalogItem {
  id: string;
  kind: KFoodCatalogKind;
  name: string;
  nameKo: string;
  description: string;
  locale: KFoodLocale;
  fallbackLocale?: "ko";
  localizationStatus: KFoodLocalizationStatus;
  sourceLabel: string;
  category?: string;
  romanization?: string;
  recipe?: Omit<KFoodRecipeRecord, "summaryKo" | "nameKo" | "translationStatus" | "officialMenuId"> & {
    officialMenuId?: string;
    ingredientLocale: "ko";
  };
}

export interface KFoodCatalogSearchOptions {
  kind?: KFoodCatalogKind;
  locale?: KFoodLocale;
  query?: string;
  status?: "all" | "official" | "review-needed";
  limit?: number;
}
