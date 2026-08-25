import { NextResponse } from "next/server";
import { searchKakaoPlaces } from "@/lib/integrations/kakao-local";
import { parseRestaurantRecommendationRequest } from "@/lib/restaurant-recommendation-request";
import { parseRestaurantIntent, recommendRestaurants } from "@/lib/restaurant-recommendation";
import { matchKakaoPlacesToSeoulTourismRestaurants } from "@/lib/db/seoul-tourism-restaurant-repository";
import { resolveFranchisePlaceDataLinks } from "@/lib/franchise-place-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청 본문이 필요합니다." }, { status: 400 });
  }

  const parsed = parseRestaurantRecommendationRequest(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { query, latitude, longitude, allergies, foodAllergens } = parsed.value;
  const intent = parseRestaurantIntent(query, allergies, foodAllergens);
  const lookup = await searchKakaoPlaces(intent.keyword, latitude, longitude, "live");
  if (!lookup.status.healthy && lookup.places.length === 0) {
    return NextResponse.json({ error: lookup.status.message, source: lookup.status }, { status: 503 });
  }

  const [datasetMatches, franchisePlaceLinks] = await Promise.all([
    matchKakaoPlacesToSeoulTourismRestaurants(lookup.places),
    resolveFranchisePlaceDataLinks(lookup.places),
  ]);
  return NextResponse.json({
    intent,
    recommendations: recommendRestaurants(lookup.places, intent.allergies, intent.foodAllergens, datasetMatches, franchisePlaceLinks),
    source: lookup.status,
    center: { latitude, longitude },
  }, { headers: { "Cache-Control": "no-store" } });
}
