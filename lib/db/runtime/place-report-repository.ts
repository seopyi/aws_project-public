import { createHash } from "node:crypto";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db/pool";
import { placeReportFromRow, type PlaceReportRow } from "@/lib/db/runtime/shared";
import { createPlaceReport, summarizePlaceReports } from "@/lib/place-reports";
import type { PlaceQuestionReport, PlaceQuestionReportDraft, PlaceQuestionReportSummary } from "@/lib/types";

type PublicPlaceReport = Omit<PlaceQuestionReport, "reporterHash">;

function publicPlaceReport(report: PlaceQuestionReport): PublicPlaceReport {
  const { reporterHash: _reporterHash, ...publicReport } = report;
  return publicReport;
}

export async function savePlaceQuestionReportToDatabase(
  draft: PlaceQuestionReportDraft,
  reporterToken: string,
): Promise<{ report: PublicPlaceReport; updatedExisting: boolean }> {
  if (reporterToken.length < 16 || reporterToken.length > 160) throw new Error("INVALID_REPORTER_TOKEN");
  const reporterHash = createHash("sha256").update(reporterToken).digest("hex");
  const report = createPlaceReport(draft, reporterHash);
  return withDatabaseTransaction(async (client) => {
    await client.query("DELETE FROM place_reports WHERE expires_at <= now()");
    const result = await client.query<PlaceReportRow>(`
      INSERT INTO place_reports(
        id, place_id, place_name, question_id, question_ko, question_en, response_mode,
        answer, answer_note, source_mode, reporter_hash, reported_at, expires_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (place_id, question_id, reporter_hash) DO UPDATE SET
        place_name = EXCLUDED.place_name,
        question_ko = EXCLUDED.question_ko,
        question_en = EXCLUDED.question_en,
        response_mode = EXCLUDED.response_mode,
        answer = EXCLUDED.answer,
        answer_note = EXCLUDED.answer_note,
        source_mode = EXCLUDED.source_mode,
        reported_at = EXCLUDED.reported_at,
        expires_at = EXCLUDED.expires_at
      RETURNING *, (xmax = 0) AS inserted
    `, [
      report.id, report.placeId, report.placeName, report.questionId, report.questionKo, report.questionEn,
      report.responseMode, report.answer, report.answerNote ?? null, report.sourceMode, report.reporterHash,
      report.reportedAt, report.expiresAt,
    ]);
    const saved = placeReportFromRow(result.rows[0]);
    return { report: publicPlaceReport(saved), updatedExisting: !result.rows[0].inserted };
  });
}

export async function getPlaceQuestionReportSummariesFromDatabase(placeId: string): Promise<PlaceQuestionReportSummary[]> {
  const result = await queryDatabase<PlaceReportRow>(`
    SELECT * FROM place_reports WHERE place_id = $1 AND expires_at > now() ORDER BY reported_at DESC
  `, [placeId]);
  return summarizePlaceReports(result.rows.map(placeReportFromRow), placeId);
}
