import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Diet, JudgedMenu, Profile } from "@/lib/types";

const dietConflictLabels: Record<Diet, string> = {
  halal: "할랄 조건과 충돌",
  vegetarian: "채식 조건과 충돌",
  vegan: "비건 조건과 충돌",
  "no-pork": "돼지고기 포함",
  "no-beef": "소고기 포함",
};

type ReasonProfile = Pick<Profile, "allergies" | "diets" | "foodAllergens" | "iuisAllergens">;

export function compactMenuReason(
  menu: Pick<JudgedMenu, "verdict" | "reasons" | "ingredients">,
  profile: ReasonProfile,
): string | null {
  if (menu.verdict !== "avoid") return null;

  const selectedFoods = profile.foodAllergens ?? [];
  const effectiveAllergies = new Set([
    ...profile.allergies,
    ...(profile.iuisAllergens ?? []).map((item) => item.allergen),
    ...selectedFoods.flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);
  const allergenConflict = menu.ingredients.find((ingredient) =>
    ingredient.allergens?.some((allergen) => effectiveAllergies.has(allergen))
      || ingredient.foodAllergens?.some((food) => selectedFoods.includes(food)));
  if (allergenConflict) return `${allergenConflict.name} 포함`;

  for (const diet of profile.diets) {
    if (menu.ingredients.some((ingredient) => ingredient.violates?.includes(diet))) return dietConflictLabels[diet];
  }

  const firstReason = menu.reasons[0]?.trim();
  if (!firstReason) return null;

  const plainReason = firstReason.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (plainReason.startsWith("세부 식품:")) return `${plainReason.replace(/^세부 식품:\s*/, "")} 포함`;
  if (plainReason.startsWith("상세 알레르기:") || plainReason.startsWith("선택한 상세 단백질:")) {
    return "선택한 알레르기와 충돌";
  }
  if (plainReason.endsWith("포함") || plainReason.endsWith("충돌")) return plainReason;
  return `${plainReason} 포함`;
}
