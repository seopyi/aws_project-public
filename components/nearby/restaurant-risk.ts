import { ALLERGEN_BY_ID } from "@/data/allergens";
import { assessPlaceRisk, type PlaceRiskAssessment } from "@/lib/cuisine-risk";
import type { TranslationKey } from "@/lib/i18n";
import type { AppLanguage, MenuDisclosureSourceType, Profile } from "@/lib/types";
import type { RestaurantRecommendation, SeoulTourismMenuPreview } from "@/lib/restaurant-types";

export type Coordinates = { latitude: number; longitude: number };
export type RiskMap = Map<string, PinRiskAssessment>;

export const DEFAULT_COORDINATES: Coordinates = { latitude: 37.497942, longitude: 127.027621 };

export const riskLabelKeys: Record<PlaceRiskAssessment["level"], TranslationKey> = {
  "few-checks": "nearby.pin.official",
  "many-checks": "nearby.pin.check",
  "avoid-suggested": "nearby.pin.allergen",
};

export const riskHelperKeys: Record<PlaceRiskAssessment["level"], TranslationKey> = {
  "few-checks": "nearby.pin.officialHelp",
  "many-checks": "nearby.pin.checkHelp",
  "avoid-suggested": "nearby.pin.allergenHelp",
};

export type RestaurantBasis = {
  kind: "official" | "provided" | "menu-known" | "place-only";
  icon: string;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
};

export type PinRiskAssessment = PlaceRiskAssessment & { basisKey: TranslationKey };

export function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`;
}

export function allergyName(id: string) {
  return ALLERGEN_BY_ID.get(id as Parameters<typeof ALLERGEN_BY_ID.get>[0])?.labelKo ?? id;
}

export function localizedPublicMenu(menu: SeoulTourismMenuPreview, language: AppLanguage) {
  if (language === "en") return { name: menu.nameEn ?? menu.nameKo, description: menu.descriptionEn ?? menu.descriptionKo };
  if (language === "ja") return { name: menu.nameJa ?? menu.nameEn ?? menu.nameKo, description: menu.descriptionJa ?? menu.descriptionEn ?? menu.descriptionKo };
  if (language === "zh") return { name: menu.nameZhCn ?? menu.nameZhTw ?? menu.nameEn ?? menu.nameKo, description: menu.descriptionZhCn ?? menu.descriptionZhTw ?? menu.descriptionEn ?? menu.descriptionKo };
  return { name: menu.nameKo, description: menu.descriptionKo };
}

export function isOfficialDisclosureType(sourceType: MenuDisclosureSourceType) {
  return sourceType === "official-url"
    || sourceType === "official-capture"
    || sourceType === "official-provided-workbook";
}

export function restaurantBasis(recommendation: RestaurantRecommendation): RestaurantBasis {
  if (recommendation.evidence.level === "restaurant-verified" || recommendation.evidence.level === "official-brand") {
    return { kind: "official", icon: "✓", titleKey: "nearby.evidenceGuideOfficial", bodyKey: "nearby.evidenceBasisOfficialBody" };
  }
  if (recommendation.evidence.level === "brand-reference-unverified") {
    return { kind: "provided", icon: "▤", titleKey: "nearby.evidenceGuideProvided", bodyKey: "nearby.evidenceBasisProvidedBody" };
  }
  if (recommendation.linkStatus === "seoul-tourism-exact" || recommendation.linkStatus === "kakao-place-id") {
    return { kind: "menu-known", icon: "≡", titleKey: "nearby.evidenceGuidePublic", bodyKey: "nearby.evidenceBasisMenuBody" };
  }
  if (recommendation.datasetMatch && recommendation.datasetMatch.candidates.length > 0) {
    return { kind: "menu-known", icon: "≡", titleKey: "nearby.evidenceGuidePublic", bodyKey: "nearby.evidenceBasisMenuBody" };
  }
  return { kind: "place-only", icon: "?", titleKey: "nearby.evidenceGuidePlaceOnly", bodyKey: "nearby.evidenceBasisPlaceOnlyBody" };
}

/** 지도 핀은 카테고리 추정이 아니라 식당에 연결된 근거와 개인 충돌을 표시한다. */
export function recommendationPinRisk(recommendation: RestaurantRecommendation, profile: Profile): PinRiskAssessment {
  const categoryAssessment = assessPlaceRisk(recommendation.place, profile);
  const matchedAllergens = [...new Set(recommendation.menus.flatMap((menu) => menu.matchedAllergens))];
  const matchedFoodAllergens = [...new Set(recommendation.menus.flatMap((menu) => menu.matchedFoodAllergens))];
  const hasPersonalConflict = matchedAllergens.length > 0 || matchedFoodAllergens.length > 0;
  const hasOfficialDisclosure = recommendation.evidence.level === "restaurant-verified"
    || recommendation.evidence.level === "official-brand"
    || Boolean(recommendation.brandDisclosure && isOfficialDisclosureType(recommendation.brandDisclosure.sourceType));

  return {
    ...categoryAssessment,
    level: hasPersonalConflict ? "avoid-suggested" : hasOfficialDisclosure ? "few-checks" : "many-checks",
    conflictingAllergens: matchedAllergens,
    hiddenConflicts: [],
    conflictingDiets: [],
    checkCount: new Set([...matchedAllergens, ...matchedFoodAllergens]).size,
    basisKey: hasPersonalConflict
      ? "nearby.pin.basisConflict"
      : hasOfficialDisclosure
        ? "nearby.pin.basisOfficial"
        : "nearby.pin.basisReference",
  };
}
