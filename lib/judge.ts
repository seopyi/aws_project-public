import type { JudgedMenu, MenuItem, Profile } from "@/lib/types";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { assessMenuEvidence } from "@/lib/evidence-policy";
import { isSourceBackedFranchiseDisclosure } from "@/lib/franchise-allergen-catalog";

export function judgeMenu(menu: MenuItem, profile: Profile): JudgedMenu {
  const evidence = assessMenuEvidence(menu);
  const reasons = new Set<string>();
  const selectedFoodAllergens = profile.foodAllergens ?? [];
  const effectiveAllergies = new Set([
    ...profile.allergies,
    ...selectedFoodAllergens.flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);

  if (evidence.capabilities.canCompareKnownConflicts) {
    for (const ingredient of menu.ingredients) {
      const allergyHits = ingredient.allergens?.filter((item) => effectiveAllergies.has(item)) ?? [];
      const foodHits = ingredient.foodAllergens?.filter((item) => selectedFoodAllergens.includes(item)) ?? [];
      const dietHits = ingredient.violates?.filter((item) => profile.diets.includes(item)) ?? [];
      if (allergyHits.length > 0 || foodHits.length > 0 || dietHits.length > 0) {
        reasons.add(`${ingredient.name} (${ingredient.nameEn})`);
      }
      if (foodHits.length > 0) reasons.add(`세부 식품: ${foodHits.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id).join(", ")}`);
    }
  }

  if (reasons.size > 0) {
    return { ...menu, verdict: "avoid", reasons: [...reasons], evidence };
  }

  const extendedFoods = selectedFoodAllergens.filter((sourceId) => !FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen);
  const hasExtendedCoverage = menu.ingredients.every((ingredient) => Array.isArray(ingredient.foodAllergens));
  if (extendedFoods.length > 0 && !hasExtendedCoverage) {
    return {
      ...menu,
      verdict: "ask",
      reasons: [`${extendedFoods.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id).join("·")} 세부 식품 정보는 매장 확인이 필요해요`],
      evidence,
    };
  }

  if (menu.verifiedAt && evidence.capabilities.canSuggestCandidate) {
    return { ...menu, verdict: "safe", reasons: ["매장에서 재료를 확인했어요"], evidence };
  }

  if (isSourceBackedFranchiseDisclosure(menu) && evidence.capabilities.canSuggestCandidate) {
    return { ...menu, verdict: "safe", reasons: ["브랜드 공개 알레르기표에서 선택 조건과 겹치는 항목을 찾지 못했어요"], evidence };
  }

  return {
    ...menu,
    verdict: "ask",
    reasons: [menu.verificationClaim ? "매장 확인이 필요한 재료가 있어요" : "아직 매장 검증 전이에요"],
    evidence,
  };
}

export function judgeMenus(menus: MenuItem[], profile: Profile): JudgedMenu[] {
  const rank = { safe: 0, ask: 1, avoid: 2 } as const;
  return menus.map((menu) => judgeMenu(menu, profile)).sort((a, b) => rank[a.verdict] - rank[b.verdict]);
}
