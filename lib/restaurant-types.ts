import type { Allergen, EvidenceAssessment, EvidenceLevel, MenuDisclosureSourceType } from "@/lib/types";

export type RestaurantMenuCoverage = "complete" | "partial";
export type RestaurantMenuVerdict = "candidate" | "avoid" | "unknown";
export type RestaurantLinkStatus = "kakao-place-id" | "franchise-branch-exact" | "official-brand-reference" | "seoul-tourism-exact" | "seoul-tourism-suggested" | "seoul-tourism-ambiguous" | "unlinked";
export type PlaceDataTargetType = "seoul-tourism-restaurant" | "franchise-brand";
export type PlaceDataLinkStatus = "auto-exact" | "manual-confirmed";
export type PlaceDataMatchMethod = "name-branch-district-exact" | "name-district-unique" | "brand-alias-exact" | "manual";
export type RestaurantLinkLabelKey =
  | "nearby.link.franchiseExact"
  | "nearby.link.brandReference"
  | "nearby.link.publicExact"
  | "nearby.link.publicSuggested"
  | "nearby.link.publicAmbiguous"
  | "nearby.link.unlinked"
  | "nearby.link.placeDatabase";
export type RestaurantMenuSourceKey =
  | "nearby.menuSource.officialBrand"
  | "nearby.menuSource.brandReference"
  | "nearby.menuSource.placeDatabase";

export interface PlaceDataLink {
  kakaoPlaceId: string;
  targetType: PlaceDataTargetType;
  targetId: string;
  linkStatus: PlaceDataLinkStatus;
  matchMethod: PlaceDataMatchMethod;
  matchSignals: string[];
  sourceDataVersion?: string;
  confirmedAt: string;
}

export interface KakaoPlace {
  id: string;
  placeName: string;
  categoryName: string;
  phone: string;
  addressName: string;
  roadAddressName: string;
  longitude: number;
  latitude: number;
  placeUrl: string;
  distanceMeters: number;
}

export interface RestaurantMenuRecord {
  id: string;
  name: string;
  nameEn: string;
  price: number;
  allergens: Allergen[];
  foodAllergens?: string[];
  foodAllergenCoverage?: "complete";
  coverage: RestaurantMenuCoverage;
  evidence: string;
}

export interface RestaurantMenuDatabaseRecord {
  kakaoPlaceId: string;
  storeName: string;
  source: string;
  verifiedAt: string;
  evidenceLevel: EvidenceLevel;
  menus: RestaurantMenuRecord[];
}

export interface RecommendedRestaurantMenu extends RestaurantMenuRecord {
  verdict: RestaurantMenuVerdict;
  matchedAllergens: Allergen[];
  matchedFoodAllergens: string[];
}

export interface SeoulTourismMenuPreview {
  sourceMenuId: string;
  nameKo: string;
  nameEn?: string;
  nameJa?: string;
  nameZhCn?: string;
  nameZhTw?: string;
  descriptionKo?: string;
  descriptionEn?: string;
  descriptionJa?: string;
  descriptionZhCn?: string;
  descriptionZhTw?: string;
}

export interface SeoulTourismRestaurantCandidate {
  sourceRestaurantId: string;
  sourceDataVersion?: string;
  nameKo: string;
  nameEn?: string;
  nameJa?: string;
  nameZhCn?: string;
  nameZhTw?: string;
  regionKo?: string;
  branchKo?: string;
  menuCount: number;
  score: number;
  signals: string[];
  menus: SeoulTourismMenuPreview[];
}

export interface SeoulTourismPlaceMatch {
  status: "exact" | "suggested" | "ambiguous";
  candidates: SeoulTourismRestaurantCandidate[];
  placeLink?: PlaceDataLink;
}

export interface RestaurantRecommendation {
  place: KakaoPlace;
  evidence: EvidenceAssessment;
  linkStatus: RestaurantLinkStatus;
  linkLabelKey: RestaurantLinkLabelKey;
  placeIdentity: "exact" | "candidate" | "unlinked";
  menuDataScope: "verified-place" | "historical-public" | "brand-reference" | "none";
  placeLink?: PlaceDataLink;
  menuSourceKey?: RestaurantMenuSourceKey;
  menuVerifiedAt?: string;
  brandDisclosure?: {
    brandId: string;
    brandName: string;
    sourceType: MenuDisclosureSourceType;
    sourceUrl?: string;
    dataAsOf: string;
    totalMenuCount: number;
  };
  datasetMatch?: SeoulTourismPlaceMatch;
  menus: RecommendedRestaurantMenu[];
  checkableMenuCount: number;
  candidateMenuCount: number;
  excludedMenuCount: number;
  unknownMenuCount: number;
  recommendation: "candidate" | "caution" | "insufficient";
}

export interface RestaurantSearchIntent {
  original: string;
  keyword: string;
  allergies: Allergen[];
  inferredAllergies: Allergen[];
  foodAllergens: string[];
  inferredFoodAllergens: string[];
}

export interface KakaoPlaceSourceStatus {
  configured: boolean;
  reachable: boolean;
  healthy: boolean;
  mode: "fixture" | "live";
  message: string;
  recordCount: number;
  checkedAt: string;
}

export interface RestaurantRecommendationResponse {
  intent: RestaurantSearchIntent;
  recommendations: RestaurantRecommendation[];
  source: KakaoPlaceSourceStatus;
  center: { latitude: number; longitude: number };
}
