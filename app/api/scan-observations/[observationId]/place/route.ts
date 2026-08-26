import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { resolveScanPlaceCandidate } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ observationId: string }> }) {
  return handleRoute(async () => {
    const { observationId } = await context.params;
    const body = (await request.json()) as { action?: unknown };
    const action = body.action === "confirm" || body.action === "dismiss" ? body.action : undefined;
    if (!observationId.trim() || !action) throw apiError("SCAN_PLACE_ACTION_REQUIRED", 400);
    return { observation: await resolveScanPlaceCandidate(observationId, action) };
  }, {
    fallback: "UNKNOWN",
    statusByCode: { SCAN_OBSERVATION_NOT_FOUND: 404, SCAN_PLACE_ALREADY_RESOLVED: 409 },
  });
}
