import { NextResponse } from "next/server";
import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { searchKakaoPlaces } from "@/lib/integrations/kakao-local";
import { parseRestaurantIntent, recommendRestaurants } from "@/lib/restaurant-recommendation";
import type { Allergen } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode");
  if (mode !== "fixture" && mode !== "live") return NextResponse.json({ error: "mode는 fixture 또는 live여야 합니다." }, { status: 400 });

  const query = (url.searchParams.get("query") ?? "음식점").trim().slice(0, 100);
  const latitude = Number(url.searchParams.get("lat"));
  const longitude = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: "유효한 현재 위치가 필요합니다." }, { status: 400 });
  }

  const profileAllergies = (url.searchParams.get("allergies") ?? "").split(",")
    .filter((value): value is Allergen => ALLERGEN_BY_ID.has(value as Allergen));
  const profileFoodAllergens = (url.searchParams.get("foodAllergens") ?? "").split(",").filter((value) => FOOD_ALLERGEN_BY_ID.has(value));
  const intent = parseRestaurantIntent(query, profileAllergies, profileFoodAllergens);
  const lookup = await searchKakaoPlaces(intent.keyword, latitude, longitude, mode);
  if (!lookup.status.healthy && lookup.places.length === 0) {
    return NextResponse.json({ error: lookup.status.message, source: lookup.status }, { status: 503 });
  }

  return NextResponse.json({
    intent,
    recommendations: recommendRestaurants(lookup.places, intent.allergies, intent.foodAllergens),
    source: lookup.status,
    center: { latitude, longitude },
  });
}
