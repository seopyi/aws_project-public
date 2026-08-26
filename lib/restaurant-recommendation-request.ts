import { ALLERGEN_BY_ID } from "@/data/allergens";
import type { ApiErrorCode } from "@/lib/api-error";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Allergen } from "@/lib/types";

export interface RestaurantRecommendationRequest {
  query: string;
  latitude: number;
  longitude: number;
  allergies: Allergen[];
  foodAllergens: string[];
}

export type RestaurantRecommendationRequestResult =
  | { ok: true; value: RestaurantRecommendationRequest }
  | { ok: false; error: ApiErrorCode };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseRestaurantRecommendationRequest(value: unknown): RestaurantRecommendationRequestResult {
  if (!isRecord(value)) return { ok: false, error: "REQUEST_BODY_INVALID" };

  const latitude = value.latitude;
  const longitude = value.longitude;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { ok: false, error: "LOCATION_REQUIRED" };
  }

  const query = typeof value.query === "string" ? value.query.trim().slice(0, 100) : "음식점";
  const allergies = Array.isArray(value.allergies)
    ? [...new Set(value.allergies.filter((item): item is Allergen => typeof item === "string" && ALLERGEN_BY_ID.has(item as Allergen)))]
    : [];
  const foodAllergens = Array.isArray(value.foodAllergens)
    ? [...new Set(value.foodAllergens.filter((item): item is string => typeof item === "string" && FOOD_ALLERGEN_BY_ID.has(item)))]
    : [];

  return {
    ok: true,
    value: { query: query || "음식점", latitude, longitude, allergies, foodAllergens },
  };
}
