import type { Allergen } from "@/lib/types";

export type RestaurantMenuCoverage = "complete" | "partial";
export type RestaurantMenuVerdict = "candidate" | "avoid" | "unknown";
export type RestaurantLinkStatus = "kakao-place-id" | "unlinked";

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
  menus: RestaurantMenuRecord[];
}

export interface RecommendedRestaurantMenu extends RestaurantMenuRecord {
  verdict: RestaurantMenuVerdict;
  matchedAllergens: Allergen[];
  matchedFoodAllergens: string[];
}

export interface RestaurantRecommendation {
  place: KakaoPlace;
  linkStatus: RestaurantLinkStatus;
  linkLabel: string;
  menuSource?: string;
  menuVerifiedAt?: string;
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
