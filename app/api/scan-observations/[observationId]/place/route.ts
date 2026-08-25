import { NextResponse } from "next/server";
import { resolveScanPlaceCandidate } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ observationId: string }> }) {
  try {
    const { observationId } = await context.params;
    const body = (await request.json()) as { action?: unknown };
    const action = body.action === "confirm" || body.action === "dismiss" ? body.action : undefined;
    if (!observationId.trim() || !action) return NextResponse.json({ error: "confirm 또는 dismiss 동작이 필요합니다." }, { status: 400 });
    const observation = await resolveScanPlaceCandidate(observationId, action);
    return NextResponse.json({ observation });
  } catch (error) {
    const code = error instanceof Error ? error.message : "PLACE_LINK_FAILED";
    const notFound = code === "SCAN_OBSERVATION_NOT_FOUND";
    return NextResponse.json({ error: notFound ? "촬영 기록을 찾지 못했습니다." : "이미 처리했거나 식당 후보가 없는 촬영입니다." }, { status: notFound ? 404 : 409 });
  }
}
