import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { TranslationKey, TranslationParams } from "@/lib/i18n";
import type { AppLanguage, Diet, Ingredient, JudgedMenu, Profile } from "@/lib/types";

/** 화면이 앱 언어로 문구를 고를 수 있게, 번역 키와 값만 넘긴다. */
export interface MenuReasonText {
  key: TranslationKey;
  params?: TranslationParams;
}

const dietReasonKeys: Record<Diet, TranslationKey> = {
  halal: "results.reason.diet.halal",
  vegetarian: "results.reason.diet.vegetarian",
  vegan: "results.reason.diet.vegan",
  "no-pork": "results.reason.diet.noPork",
  "no-beef": "results.reason.diet.noBeef",
};

type ReasonProfile = Pick<Profile, "allergies" | "diets" | "foodAllergens">;

/** 재료·식품 이름은 UI 문구가 아니라 데이터다. 앱 언어에 맞는 표기를 고르되 없으면 원문을 쓴다. */
function ingredientLabel(ingredient: Pick<Ingredient, "name" | "nameEn">, language: AppLanguage): string {
  return language === "ko" ? ingredient.name : ingredient.nameEn || ingredient.name;
}

function foodLabel(sourceId: string, language: AppLanguage): string {
  const food = FOOD_ALLERGEN_BY_ID.get(sourceId);
  if (!food) return sourceId;
  return language === "ko" ? food.labelKo : food.labelEn || food.labelKo;
}

export function compactMenuReason(
  menu: Pick<JudgedMenu, "verdict" | "reasons" | "ingredients">,
  profile: ReasonProfile,
  language: AppLanguage,
): MenuReasonText | null {
  if (menu.verdict !== "avoid") return null;

  const selectedFoods = profile.foodAllergens ?? [];
  const effectiveAllergies = new Set([
    ...profile.allergies,
    ...selectedFoods.flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);
  const allergenConflict = menu.ingredients.find((ingredient) =>
    ingredient.allergens?.some((allergen) => effectiveAllergies.has(allergen))
      || ingredient.foodAllergens?.some((food) => selectedFoods.includes(food)));
  if (allergenConflict) {
    return { key: "results.reason.ingredient", params: { name: ingredientLabel(allergenConflict, language) } };
  }

  for (const diet of profile.diets) {
    if (menu.ingredients.some((ingredient) => ingredient.violates?.includes(diet))) return { key: dietReasonKeys[diet] };
  }

  // 재료 목록이 비어 있는 저장 데이터는 판정이 남긴 근거 코드로 문구를 만든다.
  for (const reason of menu.reasons) {
    if (reason.code === "ingredient-conflict") {
      return { key: "results.reason.ingredient", params: { name: language === "ko" ? reason.ingredient : reason.ingredientEn || reason.ingredient } };
    }
    if (reason.code === "food-allergen-conflict" && reason.foods.length > 0) {
      return { key: "results.reason.ingredient", params: { name: reason.foods.map((food) => foodLabel(food, language)).join(", ") } };
    }
  }

  return null;
}
