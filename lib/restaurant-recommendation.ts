import { ALLERGEN_BY_ID, ALLERGEN_TAXONOMY } from "@/data/allergens";
import { RESTAURANT_MENU_DB_BY_KAKAO_ID } from "@/data/restaurant-menu-db";
import { FOOD_ALLERGEN_BY_ID, FOOD_ALLERGEN_CATALOG } from "@/data/food-allergens";
import { evidenceAssessment } from "@/lib/evidence-policy";
import { franchiseDisclosureForBrandId, franchiseDisclosureForPlaceName } from "@/lib/franchise-allergen-catalog";
import type { Allergen } from "@/lib/types";
import type { EvidenceAssessment } from "@/lib/types";
import type { KakaoPlace, PlaceDataLink, RecommendedRestaurantMenu, RestaurantRecommendation, RestaurantSearchIntent, SeoulTourismPlaceMatch } from "@/lib/restaurant-types";

const FOOD_KEYWORDS = ["알리오올리오", "크림파스타", "토마토파스타", "순두부", "돈까스", "돈카츠", "파스타", "스파게티", "중식", "중국집", "짜장면", "짬뽕", "한식"];
const ALLERGY_CONTEXT_PATTERN = /알레르|못\s*먹|먹으면|피하|빼고|제외|없이|안\s*먹|금지/;

function hasAllergyContext(text: string): boolean {
  return ALLERGY_CONTEXT_PATTERN.test(text.toLocaleLowerCase());
}

function escapedPattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasStandaloneMention(text: string, aliases: string[]): boolean {
  const normalized = text.normalize("NFC").toLocaleLowerCase();
  return aliases.some((alias) => {
    const value = alias.normalize("NFC").toLocaleLowerCase().replace(/\s+/g, "");
    if (!value) return false;
    const pattern = new RegExp(`(?:^|[^가-힣a-z0-9])${escapedPattern(value)}(?:은|는|이|가|을|를|와|과|랑|도|만)?(?=$|[^가-힣a-z0-9])`, "u");
    return pattern.test(normalized);
  });
}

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
  const inferenceText = hasAllergyContext(original) ? original : "";
  const inferredAllergies = inferAllergensFromNaturalText(inferenceText).filter((allergen) => {
    const taxon = ALLERGEN_BY_ID.get(allergen);
    return taxon ? hasStandaloneMention(inferenceText, [taxon.labelKo, ...taxon.aliases]) : false;
  });
  const inferredFoodAllergens = inferFoodAllergensFromNaturalText(inferenceText).filter((sourceId) => {
    const source = FOOD_ALLERGEN_BY_ID.get(sourceId);
    return source ? hasStandaloneMention(inferenceText, [source.labelKo, ...source.aliasesKo]) : false;
  });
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
    .replace(/나는?|제가?|저는?|내가?|알레르기(가|는|도)?|있는데|인데|있고|있어요|있어|먹고\s*싶어(요)?|먹고싶다|관련|빼고|제외|랑|하고|와|과/gi, " ")
    .split(/\s+/)
    .filter((token) => token
      && !ALLERGEN_TAXONOMY.some((taxon) => inferredAllergies.includes(taxon.id)
        && [taxon.labelKo, ...taxon.aliases].some((alias) => token.toLocaleLowerCase() === alias.toLocaleLowerCase().replace(/\s+/g, "")))
      && !FOOD_ALLERGEN_CATALOG.sources.some((source) => inferredFoodAllergens.includes(source.id)
        && [source.labelKo, ...source.aliasesKo].some((alias) => token.toLocaleLowerCase() === alias.toLocaleLowerCase().replace(/\s+/g, ""))))
    .join(" ")
    .trim();
  return { original, keyword: keyword || "음식점", allergies, inferredAllergies, foodAllergens, inferredFoodAllergens };
}

function evaluateMenu(
  allergies: Allergen[],
  foodAllergens: string[],
  menu: RecommendedRestaurantMenu,
  evidence: EvidenceAssessment,
  branchAvailabilityConfirmed = true,
): RecommendedRestaurantMenu {
  const matchedAllergens = menu.allergens.filter((allergen) => allergies.includes(allergen));
  const matchedFoodAllergens = (menu.foodAllergens ?? []).filter((sourceId) => foodAllergens.includes(sourceId));
  const needsExtendedCoverage = foodAllergens.some((sourceId) => !FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen);
  const hasConflict = matchedAllergens.length > 0 || matchedFoodAllergens.length > 0;
  return {
    ...menu,
    matchedAllergens,
    matchedFoodAllergens,
    verdict: hasConflict && evidence.capabilities.canCompareKnownConflicts
      ? "avoid"
      : evidence.capabilities.canSuggestCandidate
        && branchAvailabilityConfirmed
        && menu.coverage === "complete"
        && (!needsExtendedCoverage || menu.foodAllergenCoverage === "complete") ? "candidate" : "unknown",
  };
}

function recommendationRank(value: RestaurantRecommendation): number {
  if (value.linkStatus === "kakao-place-id") return 0;
  if (value.linkStatus === "franchise-branch-exact") return 1;
  if (value.linkStatus === "official-brand-reference") return 2;
  if (value.linkStatus === "seoul-tourism-exact") return 3;
  if (value.linkStatus === "seoul-tourism-suggested") return 4;
  if (value.linkStatus === "seoul-tourism-ambiguous") return 5;
  return 6;
}

export function recommendRestaurants(
  places: KakaoPlace[],
  allergies: Allergen[],
  foodAllergens: string[] = [],
  datasetMatches: ReadonlyMap<string, SeoulTourismPlaceMatch> = new Map(),
  franchisePlaceLinks: ReadonlyMap<string, PlaceDataLink> = new Map(),
): RestaurantRecommendation[] {
  return places.map<RestaurantRecommendation>((place) => {
    const record = RESTAURANT_MENU_DB_BY_KAKAO_ID.get(place.id);
    const datasetMatch = datasetMatches.get(place.id);
    const franchisePlaceLink = franchisePlaceLinks.get(place.id);
    const brandDisclosure = franchisePlaceLink
      ? franchiseDisclosureForBrandId(franchisePlaceLink.targetId)
      : franchiseDisclosureForPlaceName(place.placeName);
    if (!record && brandDisclosure) {
      const evidence = evidenceAssessment(brandDisclosure.evidenceLevel);
      const menus = brandDisclosure.menus.map((menu) => evaluateMenu(allergies, foodAllergens, {
        id: menu.id,
        name: menu.name,
        nameEn: menu.nameEn,
        price: menu.price,
        allergens: menu.ingredients.flatMap((ingredient) => ingredient.allergens ?? []),
        coverage: menu.ingredients.length > 0 ? "complete" : "partial",
        evidence: menu.provenance?.note ?? evidence.limitationKo,
        verdict: "unknown",
        matchedAllergens: [],
        matchedFoodAllergens: [],
      }, evidence, false));
      const excludedMenuCount = menus.filter((menu) => menu.verdict === "avoid").length;
      return {
        place,
        evidence,
        linkStatus: franchisePlaceLink ? "franchise-branch-exact" : "official-brand-reference",
        linkLabelKey: franchisePlaceLink
          ? "nearby.link.franchiseExact"
          : "nearby.link.brandReference",
        placeIdentity: franchisePlaceLink ? "exact" : "candidate",
        menuDataScope: "brand-reference",
        ...(franchisePlaceLink ? { placeLink: franchisePlaceLink } : {}),
        menuSourceKey: brandDisclosure.evidenceLevel === "official-brand"
          ? "nearby.menuSource.officialBrand"
          : "nearby.menuSource.brandReference",
        menuVerifiedAt: brandDisclosure.dataAsOf,
        brandDisclosure: {
          brandId: brandDisclosure.brandId,
          brandName: brandDisclosure.brandName,
          sourceType: brandDisclosure.sourceType,
          ...(brandDisclosure.sourceUrl ? { sourceUrl: brandDisclosure.sourceUrl } : {}),
          dataAsOf: brandDisclosure.dataAsOf,
          totalMenuCount: menus.length,
        },
        menus,
        checkableMenuCount: menus.length,
        candidateMenuCount: 0,
        excludedMenuCount,
        unknownMenuCount: menus.length - excludedMenuCount,
        recommendation: excludedMenuCount > 0 ? "caution" : "insufficient",
      };
    }
    if (!record && datasetMatch) {
      const evidence = evidenceAssessment("public-menu-only");
      return {
      place,
      evidence,
      linkStatus: datasetMatch.status === "exact"
        ? "seoul-tourism-exact"
        : datasetMatch.status === "suggested" ? "seoul-tourism-suggested" : "seoul-tourism-ambiguous",
      linkLabelKey: datasetMatch.status === "exact"
        ? "nearby.link.publicExact"
        : datasetMatch.status === "suggested" ? "nearby.link.publicSuggested" : "nearby.link.publicAmbiguous",
      placeIdentity: datasetMatch.status === "exact" ? "exact" : "candidate",
      menuDataScope: "historical-public",
      ...(datasetMatch.placeLink ? { placeLink: datasetMatch.placeLink } : {}),
      datasetMatch,
      menus: [],
      checkableMenuCount: 0,
      candidateMenuCount: 0,
      excludedMenuCount: 0,
      unknownMenuCount: datasetMatch.candidates[0]?.menuCount ?? 0,
      recommendation: "insufficient",
      };
    }
    if (!record) {
      const evidence = evidenceAssessment("category-only");
      return {
      place,
      evidence,
      linkStatus: "unlinked",
      linkLabelKey: "nearby.link.unlinked",
      placeIdentity: "unlinked",
      menuDataScope: "none",
      menus: [],
      checkableMenuCount: 0,
      candidateMenuCount: 0,
      excludedMenuCount: 0,
      unknownMenuCount: 0,
      recommendation: "insufficient",
      };
    }

    const evidence = evidenceAssessment(record.evidenceLevel);
    const menus = record.menus.map((menu) => evaluateMenu(allergies, foodAllergens, { ...menu, verdict: "unknown", matchedAllergens: [], matchedFoodAllergens: [] }, evidence));
    const candidateMenuCount = menus.filter((menu) => menu.verdict === "candidate").length;
    const excludedMenuCount = menus.filter((menu) => menu.verdict === "avoid").length;
    const unknownMenuCount = menus.filter((menu) => menu.verdict === "unknown").length;
    return {
      place,
      evidence,
      linkStatus: "kakao-place-id",
      linkLabelKey: "nearby.link.placeDatabase",
      placeIdentity: "exact",
      menuDataScope: "verified-place",
      menuSourceKey: "nearby.menuSource.placeDatabase",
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
