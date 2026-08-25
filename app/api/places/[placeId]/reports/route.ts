import { NextResponse } from "next/server";
import { normalizePlaceReportDraft, PLACE_REPORT_WINDOW_DAYS } from "@/lib/place-reports";
import { getPlaceQuestionReportSummaries, savePlaceQuestionReport } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ placeId: string }> }) {
  const { placeId } = await context.params;
  const normalizedPlaceId = placeId.trim().slice(0, 100);
  if (!normalizedPlaceId) return NextResponse.json({ error: "placeId가 필요합니다." }, { status: 400 });
  const summaries = await getPlaceQuestionReportSummaries(normalizedPlaceId);
  return NextResponse.json({
    placeId: normalizedPlaceId,
    windowDays: PLACE_REPORT_WINDOW_DAYS,
    totalReports: summaries.reduce((total, summary) => total + summary.reportCount, 0),
    summaries,
  });
}

export async function POST(request: Request, context: { params: Promise<{ placeId: string }> }) {
  try {
    const { placeId } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const reporterToken = typeof body.reporterToken === "string" ? body.reporterToken.trim() : "";
    const draft = normalizePlaceReportDraft({ ...body, placeId });
    const saved = await savePlaceQuestionReport(draft, reporterToken);
    return NextResponse.json(saved, { status: saved.updatedExisting ? 200 : 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_REPORT";
    const message = code === "IN_PERSON_CONFIRMATION_REQUIRED"
      ? "직원에게 직접 들은 답변인지 확인해 주세요."
      : code === "ANSWER_NOTE_REQUIRED"
        ? "직원이 알려준 답변 내용을 적어 주세요."
        : "현장 답변 형식을 확인해 주세요.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
