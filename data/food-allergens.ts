import catalogJson from "@/data/generated/who-iuis-food-sources.json";
import { FOOD_ALLERGEN_GROUPS } from "@/data/food-allergen-source-definitions";
import type { FoodAllergenCatalog } from "@/lib/types";

export const FOOD_ALLERGEN_CATALOG = catalogJson as FoodAllergenCatalog;
export const FOOD_ALLERGEN_BY_ID = new Map(FOOD_ALLERGEN_CATALOG.sources.map((source) => [source.id, source]));
export { FOOD_ALLERGEN_GROUPS };
