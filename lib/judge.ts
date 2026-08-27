import type { JudgedMenu, MenuItem, MenuReason, Profile } from "@/lib/types";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { assessMenuEvidence } from "@/lib/evidence-policy";
import { isSourceBackedFranchiseDisclosure } from "@/lib/franchise-allergen-catalog";

export function judgeMenu(menu: MenuItem, profile: Profile): JudgedMenu {
  const evidence = assessMenuEvidence(menu);
  const selectedFoodAllergens = profile.foodAllergens ?? [];
  const effectiveAllergies = new Set([
    ...profile.allergies,
    ...selectedFoodAllergens.flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);

  // 재료 이름으로 중복을 없앤다. 같은 재료가 알레르기와 식이 조건에 동시에 걸려도 근거는 하나다.
  const conflicts = new Map<string, MenuReason>();
  const conflictingFoods = new Set<string>();
  // 기준 데이터가 확인하지 못한 AI 주장은 avoid를 만들지 않고 확인 대상으로만 모은다.
  const unverified = new Map<string, MenuReason>();

  if (evidence.capabilities.canCompareKnownConflicts) {
    for (const ingredient of menu.ingredients) {
      // 과거 저장본이나 외부 요청이 AI 추정을 `allergens`에 직접 넣어도 avoid로 승격하지 않는다.
      const hasUnverifiedSource = ingredient.allergenSource === "ai-estimate"
        || (menu.provenance?.source === "ai-menu-scan" && ingredient.allergenSource === undefined);
      const allergyHits = hasUnverifiedSource
        ? []
        : ingredient.allergens?.filter((item) => effectiveAllergies.has(item)) ?? [];
      const foodHits = ingredient.foodAllergens?.filter((item) => selectedFoodAllergens.includes(item)) ?? [];
      const dietHits = hasUnverifiedSource
        ? []
        : ingredient.violates?.filter((item) => profile.diets.includes(item)) ?? [];
      if (allergyHits.length > 0 || foodHits.length > 0 || dietHits.length > 0) {
        conflicts.set(ingredient.name, {
          code: "ingredient-conflict",
          ingredient: ingredient.name,
          ingredientEn: ingredient.nameEn,
        });
      }
      for (const food of foodHits) conflictingFoods.add(food);

      const unverifiedHits = [...new Set([
        ...(ingredient.unverifiedAllergens ?? []),
        ...(hasUnverifiedSource ? ingredient.allergens ?? [] : []),
      ])].filter((item) => effectiveAllergies.has(item));
      if (unverifiedHits.length > 0) {
        unverified.set(ingredient.name, {
          code: "unverified-estimate",
          ingredient: ingredient.name,
          ingredientEn: ingredient.nameEn,
          allergens: unverifiedHits,
        });
      }
    }
  }

  if (conflicts.size > 0) {
    const reasons: MenuReason[] = [...conflicts.values()];
    if (conflictingFoods.size > 0) reasons.push({ code: "food-allergen-conflict", foods: [...conflictingFoods] });
    return { ...menu, verdict: "avoid", reasons, evidence };
  }

  if (unverified.size > 0) {
    return { ...menu, verdict: "ask", reasons: [...unverified.values()], evidence };
  }

  const extendedFoods = selectedFoodAllergens.filter((sourceId) => !FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen);
  const hasExtendedCoverage = menu.ingredients.every((ingredient) => Array.isArray(ingredient.foodAllergens));
  if (extendedFoods.length > 0 && !hasExtendedCoverage) {
    return { ...menu, verdict: "ask", reasons: [{ code: "extended-food-check-needed", foods: extendedFoods }], evidence };
  }

  if (menu.verifiedAt && evidence.capabilities.canSuggestCandidate) {
    return { ...menu, verdict: "safe", reasons: [{ code: "store-verified" }], evidence };
  }

  if (isSourceBackedFranchiseDisclosure(menu) && evidence.capabilities.canSuggestCandidate) {
    return { ...menu, verdict: "safe", reasons: [{ code: "brand-disclosure-no-conflict" }], evidence };
  }

  return {
    ...menu,
    verdict: "ask",
    reasons: [{ code: menu.verificationClaim ? "store-check-needed" : "not-verified-yet" }],
    evidence,
  };
}

export function judgeMenus(menus: MenuItem[], profile: Profile): JudgedMenu[] {
  const rank = { safe: 0, ask: 1, avoid: 2 } as const;
  return menus.map((menu) => judgeMenu(menu, profile)).sort((a, b) => rank[a.verdict] - rank[b.verdict]);
}
