import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { searchKakaoPlaces } from "@/lib/integrations/kakao-local";
import { bestScanPlaceCandidate, SCAN_PLACE_CONFIRMATION_RADIUS_METERS } from "@/lib/scan-place-link";
import { getScanObservation, recordScanPlaceCandidate } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function coordinate(value: unknown, minimum: number, maximum: number): number | undefined {
  const parsed = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : undefined;
}

export async function POST(request: Request, context: { params: Promise<{ observationId: string }> }) {
  return handleRoute(async () => {
    const { observationId } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const latitude = coordinate(body.latitude, -90, 90);
    const longitude = coordinate(body.longitude, -180, 180);
    const mode = body.mode === "fixture" || body.mode === "live" ? body.mode : undefined;
    if (!observationId.trim() || latitude === undefined || longitude === undefined || !mode) {
      throw apiError("SCAN_PLACE_REQUEST_INVALID", 400);
    }

    const scan = await getScanObservation(observationId);
    if (!scan) throw apiError("SCAN_OBSERVATION_NOT_FOUND", 404);
    // 후보 생성 요청 자체도 한 번만 허용한다. 이미 질문했거나 결정한 촬영은 다시 제시하지 않는다.
    if (scan.placeLinkStatus !== "unlinked") {
      return NextResponse.json({ candidate: null }, { headers: { "Cache-Control": "no-store" } });
    }

    const lookup = await searchKakaoPlaces("음식점", latitude, longitude, mode, {
      radiusMeters: SCAN_PLACE_CONFIRMATION_RADIUS_METERS,
      size: 15,
    });
    if (!lookup.status.healthy && lookup.places.length === 0) {
      return NextResponse.json({ candidate: null, source: lookup.status });
    }
    const candidate = bestScanPlaceCandidate(lookup.places, scan.menus, scan.restaurantHints);
    if (!candidate) return NextResponse.json({ candidate: null, source: lookup.status });

    const observation = await recordScanPlaceCandidate(observationId, candidate);
    return NextResponse.json({
      candidate: observation.placeLinkStatus === "candidate" ? observation.placeCandidate ?? null : null,
      source: lookup.status,
    }, { headers: { "Cache-Control": "no-store" } });
  }, {
    fallback: "SCAN_PLACE_CANDIDATE_FAILED",
    statusByCode: { SCAN_OBSERVATION_NOT_FOUND: 404 },
  });
}
