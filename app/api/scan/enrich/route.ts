import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { enrichSelectedMenus } from "@/lib/scan";
import { getScanObservation, saveScannedMenus, syncDishKnowledgeCatalog } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = await request.json().catch(() => null) as { observationId?: unknown; menuIds?: unknown } | null;
    if (!body || typeof body.observationId !== "string" || !Array.isArray(body.menuIds)) {
      throw apiError("SCAN_ENRICH_SELECTION_INVALID", 400);
    }
    const menuIds = body.menuIds.filter((value): value is string => typeof value === "string");
    if (menuIds.length !== body.menuIds.length) throw apiError("SCAN_ENRICH_SELECTION_INVALID", 400);

    const observation = await getScanObservation(body.observationId);
    if (!observation) throw apiError("SCAN_OBSERVATION_EXPIRED", 404);
    const enriched = await enrichSelectedMenus(observation.menus, menuIds);
    await syncDishKnowledgeCatalog(enriched.knowledgeRecords);
    await saveScannedMenus(enriched.menus);
    return NextResponse.json({ menus: enriched.menus });
  }, { fallback: "SCAN_FAILED" });
}
