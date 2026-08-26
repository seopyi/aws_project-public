import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { normalizePlaceReportDraft, PLACE_REPORT_WINDOW_DAYS } from "@/lib/place-reports";
import { getPlaceQuestionReportSummaries, savePlaceQuestionReport } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ placeId: string }> }) {
  return handleRoute(async () => {
    const { placeId } = await context.params;
    const normalizedPlaceId = placeId.trim().slice(0, 100);
    if (!normalizedPlaceId) throw apiError("PLACE_ID_REQUIRED", 400);
    const summaries = await getPlaceQuestionReportSummaries(normalizedPlaceId);
    return {
      placeId: normalizedPlaceId,
      windowDays: PLACE_REPORT_WINDOW_DAYS,
      totalReports: summaries.reduce((total, summary) => total + summary.reportCount, 0),
      summaries,
    };
  }, { fallback: "UNKNOWN" });
}

export async function POST(request: Request, context: { params: Promise<{ placeId: string }> }) {
  return handleRoute(async () => {
    const { placeId } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const reporterToken = typeof body.reporterToken === "string" ? body.reporterToken.trim() : "";
    const draft = normalizePlaceReportDraft({ ...body, placeId });
    const saved = await savePlaceQuestionReport(draft, reporterToken);
    return NextResponse.json(saved, { status: saved.updatedExisting ? 200 : 201 });
  }, {
    fallback: "UNKNOWN",
    statusByCode: {
      INVALID_REPORT: 400,
      INVALID_ANSWER_MODE: 400,
      IN_PERSON_CONFIRMATION_REQUIRED: 400,
      ANSWER_NOTE_REQUIRED: 400,
      INVALID_REPORTER_TOKEN: 400,
      REQUEST_BODY_INVALID: 400,
    },
  });
}
