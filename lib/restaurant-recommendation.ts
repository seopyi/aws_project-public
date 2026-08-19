import { ALLERGEN_BY_ID, ALLERGEN_TAXONOMY } from "@/data/allergens";
import { RESTAURANT_MENU_DB_BY_KAKAO_ID } from "@/data/restaurant-menu-db";
import { FOOD_ALLERGEN_BY_ID, FOOD_ALLERGEN_CATALOG } from "@/data/food-allergens";
import type { Allergen } from "@/lib/types";
import type { KakaoPlace, RecommendedRestaurantMenu, RestaurantRecommendation, RestaurantSearchIntent } from "@/lib/restaurant-types";

const FOOD_KEYWORDS = ["알리오올리오", "크림파스타", "토마토파스타", "순두부", "돈까스", "돈카츠", "파스타", "스파게티", "중식", "중국집", "짜장면", "짬뽕", "한식"];

function inferAllergensFromNaturalText(text: string): Allergen[] {
  const normalized = text.toLowerCase().replace(/\s+/g, "");
  const matches = ALLERGEN_TAXONOMY.flatMap((taxon) => [...new Set([taxon.labelKo, ...taxon.aliases])].flatMap((alias) => {
    const normalizedAlias = alias.toLowerCase().replace(/\s+/g, "");
    const found: { allergen: Allergen; start: number; end: number; length: number }[] = [];
    let start = normalized.indexOf(normalizedAlias);
    while (start >= 0) {
      found.push({ allergen: taxon.id, start, end: start + normalizedAlias.length, length: normalizedAlias.length });
      start = normalized.indexOf(normalizedAlias, start + 1);
    }
    return found;
  })).sort((a, b) => b.length - a.length);

  const accepted: typeof matches = [];
  for (const match of matches) {
    const shadowedByLongerAlias = accepted.some((item) => item.length > match.length && item.start <= match.start && item.end >= match.end);
    if (!shadowedByLongerAlias) accepted.push(match);
  }
  return [...new Set(accepted.map((match) => match.allergen))];
}

function inferFoodAllergensFromNaturalText(text: string): string[] {
  const normalized = text.toLowerCase().replace(/\s+/g, "");
  const matches = FOOD_ALLERGEN_CATALOG.sources.flatMap((source) => [source.labelKo, source.labelEn, ...source.aliasesKo].flatMap((alias) => {
    const value = alias.toLowerCase().replace(/\s+/g, "");
    const found: { sourceId: string; start: number; end: number; length: number }[] = [];
    let start = normalized.indexOf(value);
    while (start >= 0) {
      found.push({ sourceId: source.id, start, end: start + value.length, length: value.length });
      start = normalized.indexOf(value, start + 1);
    }
    return found;
  })).sort((a, b) => b.length - a.length || Number(a.sourceId.startsWith("all-")) - Number(b.sourceId.startsWith("all-")));
  const accepted: typeof matches = [];
  for (const match of matches) {
    const shadowed = accepted.some((item) => item.start <= match.start && item.end >= match.end
      && (item.length > match.length
        || (item.start === match.start && item.end === match.end && !item.sourceId.startsWith("all-") && match.sourceId.startsWith("all-"))));
    if (!shadowed) accepted.push(match);
  }
  return [...new Set(accepted.map((match) => match.sourceId))];
}

export function parseRestaurantIntent(input: string, profileAllergies: Allergen[], profileFoodAllergens: string[] = []): RestaurantSearchIntent {
  const original = input.trim();
  const inferredAllergies = inferAllergensFromNaturalText(original);
  const inferredFoodAllergens = inferFoodAllergensFromNaturalText(original);
  const foodAllergens = [...new Set([...profileFoodAllergens, ...inferredFoodAllergens])];
  const allergies = [...new Set([
    ...profileAllergies,
    ...inferredAllergies,
    ...foodAllergens.flatMap((id) => {
      const official = FOOD_ALLERGEN_BY_ID.get(id)?.officialAllergen;
      return official ? [official] : [];
    }),
  ])];
  const keyword = FOOD_KEYWORDS.find((candidate) => original.replaceAll(" ", "").includes(candidate)) ?? original
    .replace(/나는?|제가?|저는?|내가?|알레르기(가|는|도)?|있는데|있고|있어요|있어|먹고\s*싶어(요)?|먹고싶다|관련|빼고|제외|랑|하고|와|과/gi, " ")
    .split(/\s+/)
    .filter((token) => token
      && !ALLERGEN_TAXONOMY.some((taxon) => [taxon.labelKo, ...taxon.aliases].some((alias) => token.includes(alias)))
      && !FOOD_ALLERGEN_CATALOG.sources.some((source) => [source.labelKo, ...source.aliasesKo].some((alias) => token.includes(alias))))
    .join(" ")
    .trim();
  return { original, keyword: keyword || "음식점", allergies, inferredAllergies, foodAllergens, inferredFoodAllergens };
}

function evaluateMenu(allergies: Allergen[], foodAllergens: string[], menu: RecommendedRestaurantMenu): RecommendedRestaurantMenu {
  const matchedAllergens = menu.allergens.filter((allergen) => allergies.includes(allergen));
  const matchedFoodAllergens = (menu.foodAllergens ?? []).filter((sourceId) => foodAllergens.includes(sourceId));
  const needsExtendedCoverage = foodAllergens.some((sourceId) => !FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen);
  return {
    ...menu,
    matchedAllergens,
    matchedFoodAllergens,
    verdict: matchedAllergens.length > 0 || matchedFoodAllergens.length > 0
      ? "avoid"
      : menu.coverage === "complete" && (!needsExtendedCoverage || menu.foodAllergenCoverage === "complete") ? "candidate" : "unknown",
  };
}

function recommendationRank(value: RestaurantRecommendation): number {
  return value.linkStatus === "kakao-place-id" ? 0 : 1;
}

export function recommendRestaurants(places: KakaoPlace[], allergies: Allergen[], foodAllergens: string[] = []): RestaurantRecommendation[] {
  return places.map<RestaurantRecommendation>((place) => {
    const record = RESTAURANT_MENU_DB_BY_KAKAO_ID.get(place.id);
    if (!record) return {
      place,
      linkStatus: "unlinked",
      linkLabel: "카카오 장소만 · 실제 메뉴 미연결",
      menus: [],
      checkableMenuCount: 0,
      candidateMenuCount: 0,
      excludedMenuCount: 0,
      unknownMenuCount: 0,
      recommendation: "insufficient",
    };

    const menus = record.menus.map((menu) => evaluateMenu(allergies, foodAllergens, { ...menu, verdict: "unknown", matchedAllergens: [], matchedFoodAllergens: [] }));
    const candidateMenuCount = menus.filter((menu) => menu.verdict === "candidate").length;
    const excludedMenuCount = menus.filter((menu) => menu.verdict === "avoid").length;
    const unknownMenuCount = menus.filter((menu) => menu.verdict === "unknown").length;
    return {
      place,
      linkStatus: "kakao-place-id",
      linkLabel: "카카오 식당 ID ↔ 우리 메뉴 DB 일치",
      menuSource: record.source,
      menuVerifiedAt: record.verifiedAt,
      menus,
      checkableMenuCount: menus.length,
      candidateMenuCount,
      excludedMenuCount,
      unknownMenuCount,
      recommendation: candidateMenuCount > 0
        ? excludedMenuCount >= 3 && excludedMenuCount > candidateMenuCount ? "caution" : "candidate"
        : excludedMenuCount > 0 && unknownMenuCount === 0 ? "caution" : "insufficient",
    };
  }).sort((a, b) => recommendationRank(a) - recommendationRank(b)
    || b.candidateMenuCount - a.candidateMenuCount
    || a.excludedMenuCount - b.excludedMenuCount
    || a.place.distanceMeters - b.place.distanceMeters);
}

export function allergenLabel(allergen: Allergen): string {
  return ALLERGEN_BY_ID.get(allergen)?.labelKo ?? allergen;
}
