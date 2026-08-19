import type { JudgedMenu, MenuItem, Profile } from "@/lib/types";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { friendlyFoodProteinName, friendlyIuisProteinName, friendlyIsoallergenName } from "@/lib/iuis-display";

export function judgeMenu(menu: MenuItem, profile: Profile): JudgedMenu {
  const reasons = new Set<string>();
  const selectedIuisAllergens = profile.iuisAllergens ?? [];
  const selectedFoodAllergens = profile.foodAllergens ?? [];
  const selectedFoodProteins = profile.foodProteins ?? [];
  const effectiveAllergies = new Set([
    ...profile.allergies,
    ...selectedIuisAllergens.map((item) => item.allergen),
    ...selectedFoodAllergens.flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);

  for (const ingredient of menu.ingredients) {
    const allergyHits = ingredient.allergens?.filter((item) => effectiveAllergies.has(item)) ?? [];
    const foodHits = ingredient.foodAllergens?.filter((item) => selectedFoodAllergens.includes(item)) ?? [];
    const dietHits = ingredient.violates?.filter((item) => profile.diets.includes(item)) ?? [];
    if (allergyHits.length > 0 || foodHits.length > 0 || dietHits.length > 0) {
      reasons.add(`${ingredient.name} (${ingredient.nameEn})`);
    }
    if (foodHits.length > 0) reasons.add(`세부 식품: ${foodHits.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id).join(", ")}`);
    const iuisHits = selectedIuisAllergens.filter((item) => allergyHits.includes(item.allergen));
    if (iuisHits.length > 0) {
      reasons.add(`상세 알레르기: ${iuisHits.map((item) => `${friendlyIuisProteinName(item.allergen, item.biochemicalName)}${item.isoName ? ` · ${friendlyIsoallergenName(item.name, item.isoName)}` : ""} · 표준명 ${item.isoName ?? item.name} (${item.biochemicalName})`).join(", ")}`);
    }
    const foodProteinHits = selectedFoodProteins.filter((item) => foodHits.includes(item.sourceId)
      || Boolean(FOOD_ALLERGEN_BY_ID.get(item.sourceId)?.officialAllergen && allergyHits.includes(FOOD_ALLERGEN_BY_ID.get(item.sourceId)!.officialAllergen!)));
    if (foodProteinHits.length > 0) {
      reasons.add(`선택한 상세 단백질: ${foodProteinHits.map((item) => {
        const food = FOOD_ALLERGEN_BY_ID.get(item.sourceId)?.labelKo ?? "식품";
        return `${friendlyFoodProteinName(food, item.biochemicalName)} · 표준명 ${item.isoName ?? item.name}`;
      }).join(", ")}`);
    }
  }

  if (reasons.size > 0) {
    return { ...menu, verdict: "avoid", reasons: [...reasons] };
  }

  const extendedFoods = selectedFoodAllergens.filter((sourceId) => !FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen);
  const hasExtendedCoverage = menu.ingredients.every((ingredient) => Array.isArray(ingredient.foodAllergens));
  if (extendedFoods.length > 0 && !hasExtendedCoverage) {
    return {
      ...menu,
      verdict: "ask",
      reasons: [`${extendedFoods.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id).join("·")} 세부 식품 정보는 매장 확인이 필요해요`],
    };
  }

  if (menu.verifiedAt) {
    return { ...menu, verdict: "safe", reasons: ["매장에서 재료를 확인했어요"] };
  }

  return {
    ...menu,
    verdict: "ask",
    reasons: [menu.verificationClaim ? "매장 확인이 필요한 재료가 있어요" : "아직 매장 검증 전이에요"],
  };
}

export function judgeMenus(menus: MenuItem[], profile: Profile): JudgedMenu[] {
  const rank = { safe: 0, ask: 1, avoid: 2 } as const;
  return menus.map((menu) => judgeMenu(menu, profile)).sort((a, b) => rank[a.verdict] - rank[b.verdict]);
}
