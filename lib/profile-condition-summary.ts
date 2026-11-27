import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Diet, Profile } from "@/lib/types";

const DIET_LABELS: Record<Diet, string> = {
  halal: "할랄",
  vegetarian: "채식",
  vegan: "비건",
  "no-pork": "돼지고기 제외",
  "no-beef": "소고기 제외",
};

export interface ProfileConditionSummary {
  allergies: string[];
  diets: string[];
}

export function hasSelectedAllergies(profile: Profile): boolean {
  return profile.allergies.length > 0 || (profile.foodAllergens?.length ?? 0) > 0;
}

export function summarizeProfileConditions(profile: Profile): ProfileConditionSummary {
  const foodSources = (profile.foodAllergens ?? [])
    .map((sourceId) => FOOD_ALLERGEN_BY_ID.get(sourceId))
    .filter((source) => Boolean(source));
  const coveredOfficialAllergens = new Set(foodSources.flatMap((source) => source?.officialAllergen ? [source.officialAllergen] : []));
  const allergies = [
    ...foodSources.map((source) => source!.labelKo),
    ...profile.allergies
      .filter((allergen) => !coveredOfficialAllergens.has(allergen))
      .map((allergen) => ALLERGEN_BY_ID.get(allergen)?.labelKo ?? allergen),
  ];

  return {
    allergies: [...new Set(allergies)],
    diets: [...new Set(profile.diets.map((diet) => DIET_LABELS[diet]))],
  };
}
