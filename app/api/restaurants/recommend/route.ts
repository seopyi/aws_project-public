import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { searchKakaoPlaces } from "@/lib/integrations/kakao-local";
import { parseRestaurantRecommendationRequest } from "@/lib/restaurant-recommendation-request";
import { parseRestaurantIntent, recommendRestaurants } from "@/lib/restaurant-recommendation";
import { matchKakaoPlacesToSeoulTourismRestaurants } from "@/lib/db/seoul-tourism-restaurant-repository";
import { resolveFranchisePlaceDataLinks } from "@/lib/franchise-place-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw apiError("REQUEST_BODY_INVALID", 400);
    }

    const parsed = parseRestaurantRecommendationRequest(body);
    if (!parsed.ok) throw apiError(parsed.error, 400);
    const { query, latitude, longitude, allergies, foodAllergens } = parsed.value;
    const intent = parseRestaurantIntent(query, allergies, foodAllergens);
    const lookup = await searchKakaoPlaces(intent.keyword, latitude, longitude, "live");
    if (!lookup.status.healthy && lookup.places.length === 0) {
      // 카카오 장애 진단값은 source로 남기고, 화면 문구는 앱 언어가 고르도록 코드만 보낸다.
      return NextResponse.json({ error: "NEARBY_LOOKUP_UNAVAILABLE", source: lookup.status }, { status: 503 });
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
  }, { fallback: "NEARBY_LOOKUP_UNAVAILABLE", fallbackStatus: 503 });
}
