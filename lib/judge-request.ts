import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { sanitizeProfile } from "@/lib/profile-storage";
import type { Allergen, Ingredient, MenuItem } from "@/lib/types";

export type JudgeRequestResult =
  | { ok: true; value: { menus: MenuItem[]; profile: NonNullable<ReturnType<typeof sanitizeProfile>> } }
  | { ok: false; error: "JUDGE_INPUT_REQUIRED" | "REQUEST_BODY_INVALID" };

const ALLERGEN_SOURCES = new Set(["rda-menugen", "reference-db", "ingredient-db", "taxonomy", "ai-estimate"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, maximum = 500): value is string {
  return typeof value === "string" && value.length <= maximum;
}

function isStringArray(value: unknown, maximum = 100): value is string[] {
  return Array.isArray(value) && value.length <= maximum && value.every((item) => isBoundedString(item, 200));
}

function optionalArray<T>(value: unknown, predicate: (item: unknown) => item is T): boolean {
  return value === undefined || (Array.isArray(value) && value.length <= 100 && value.every(predicate));
}

function isIngredient(value: unknown): value is Ingredient {
  if (!isRecord(value) || !isBoundedString(value.name, 100) || !isBoundedString(value.nameEn, 120)) return false;
  if (!optionalArray(value.allergens, (item): item is Allergen => typeof item === "string" && ALLERGEN_BY_ID.has(item as Allergen))) return false;
  if (!optionalArray(value.unverifiedAllergens, (item): item is Allergen => typeof item === "string" && ALLERGEN_BY_ID.has(item as Allergen))) return false;
  if (!optionalArray(value.foodAllergens, (item): item is string => typeof item === "string" && FOOD_ALLERGEN_BY_ID.has(item))) return false;
  // 이전 스캔·DB 응답에 남아 있는 식이 조건 배열은 형태만 제한한 뒤 판정 입력에서 제거한다.
  if (value.violates !== undefined && !isStringArray(value.violates, 10)) return false;
  return value.allergenSource === undefined
    || (typeof value.allergenSource === "string" && ALLERGEN_SOURCES.has(value.allergenSource));
}

function removeDietConditions(menu: MenuItem): MenuItem {
  return {
    ...menu,
    ingredients: menu.ingredients.map(({ violates: _removed, ...ingredient }) => ingredient),
  };
}

function isMenuItem(value: unknown): value is MenuItem {
  if (!isRecord(value)) return false;
  if (![value.id, value.storeId, value.name, value.nameEn, value.category, value.description, value.emoji]
    .every((item) => isBoundedString(item, 500))) return false;
  if (typeof value.price !== "number" || !Number.isFinite(value.price) || value.price < 0) return false;
  if (typeof value.spiceLevel !== "number" || !Number.isFinite(value.spiceLevel) || value.spiceLevel < 0 || value.spiceLevel > 5) return false;
  if (!Array.isArray(value.ingredients) || value.ingredients.length > 100 || !value.ingredients.every(isIngredient)) return false;
  if (!isStringArray(value.crossContact)) return false;
  if (value.verifiedAt !== undefined && !isBoundedString(value.verifiedAt, 100)) return false;
  return true;
}

export function parseJudgeRequest(value: unknown): JudgeRequestResult {
  if (!isRecord(value) || value.profile === undefined || value.menus === undefined) {
    return { ok: false, error: "JUDGE_INPUT_REQUIRED" };
  }
  const profile = sanitizeProfile(value.profile);
  if (!profile || !Array.isArray(value.menus) || value.menus.length > 100 || !value.menus.every(isMenuItem)) {
    return { ok: false, error: "REQUEST_BODY_INVALID" };
  }
  return { ok: true, value: { menus: value.menus.map(removeDietConditions), profile } };
}
