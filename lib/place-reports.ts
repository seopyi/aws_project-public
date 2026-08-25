import { randomUUID } from "node:crypto";
import type {
  PlaceQuestionReport,
  PlaceQuestionReportDraft,
  PlaceQuestionReportSummary,
  PlaceReportAnswer,
  PlaceReportSignal,
  PlaceReportSourceMode,
  StaffQuestionResponseMode,
} from "@/lib/types";

export const PLACE_REPORT_WINDOW_DAYS = 30;

const ANSWERS = new Set<PlaceReportAnswer>(["yes", "no", "answered", "unsure"]);
const RESPONSE_MODES = new Set<StaffQuestionResponseMode>(["yes-no", "open"]);
const SOURCE_MODES = new Set<PlaceReportSourceMode>(["fixture", "live"]);

function text(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

export function normalizePlaceReportDraft(value: unknown): PlaceQuestionReportDraft {
  if (!value || typeof value !== "object") throw new Error("INVALID_REPORT");
  const input = value as Record<string, unknown>;
  const placeId = text(input.placeId, 100);
  const placeName = text(input.placeName, 120);
  const questionId = text(input.questionId, 180);
  const questionKo = text(input.questionKo, 300);
  const questionEn = text(input.questionEn, 300);
  const responseMode = input.responseMode as StaffQuestionResponseMode;
  const answer = input.answer as PlaceReportAnswer;
  const sourceMode = input.sourceMode as PlaceReportSourceMode;
  const answerNote = text(input.answerNote, 240);

  if (!placeId || !placeName || !questionId || !questionKo || !questionEn) throw new Error("INVALID_REPORT");
  if (!RESPONSE_MODES.has(responseMode) || !ANSWERS.has(answer) || !SOURCE_MODES.has(sourceMode)) throw new Error("INVALID_REPORT");
  if (input.askedInPerson !== true) throw new Error("IN_PERSON_CONFIRMATION_REQUIRED");
  if (responseMode === "yes-no" && answer === "answered") throw new Error("INVALID_ANSWER_MODE");
  if (responseMode === "open" && (answer === "yes" || answer === "no")) throw new Error("INVALID_ANSWER_MODE");
  if (responseMode === "open" && answer === "answered" && !answerNote) throw new Error("ANSWER_NOTE_REQUIRED");

  return {
    placeId,
    placeName,
    questionId,
    questionKo,
    questionEn,
    responseMode,
    answer,
    ...(answerNote ? { answerNote } : {}),
    sourceMode,
    askedInPerson: true,
  };
}

export function reportExpiry(reportedAt: Date): string {
  return new Date(reportedAt.getTime() + PLACE_REPORT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function createPlaceReport(
  draft: PlaceQuestionReportDraft,
  reporterHash: string,
  id: string = randomUUID(),
  now = new Date(),
): PlaceQuestionReport {
  return {
    id,
    placeId: draft.placeId,
    placeName: draft.placeName,
    questionId: draft.questionId,
    questionKo: draft.questionKo,
    questionEn: draft.questionEn,
    responseMode: draft.responseMode,
    answer: draft.answer,
    ...(draft.answerNote ? { answerNote: draft.answerNote } : {}),
    sourceMode: draft.sourceMode,
    reporterHash,
    reportedAt: now.toISOString(),
    expiresAt: reportExpiry(now),
  };
}

function reportSignal(reports: PlaceQuestionReport[]): PlaceReportSignal {
  if (reports[0]?.responseMode === "open") return "descriptive";
  const yes = reports.filter((report) => report.answer === "yes").length;
  const no = reports.filter((report) => report.answer === "no").length;
  const decisive = yes + no;
  if (decisive < 2) return "single";
  return Math.max(yes, no) / decisive >= .75 ? "consistent" : "mixed";
}

export function summarizePlaceReports(
  reports: PlaceQuestionReport[],
  placeId: string,
  now = new Date(),
): PlaceQuestionReportSummary[] {
  const active = reports.filter((report) => report.placeId === placeId && Date.parse(report.expiresAt) > now.getTime());
  const grouped = new Map<string, PlaceQuestionReport[]>();
  for (const report of active) {
    const current = grouped.get(report.questionId) ?? [];
    current.push(report);
    grouped.set(report.questionId, current);
  }

  return [...grouped.values()].map<PlaceQuestionReportSummary>((items) => {
    const ordered = [...items].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
    const latest = ordered[0];
    return {
      questionId: latest.questionId,
      questionKo: latest.questionKo,
      questionEn: latest.questionEn,
      responseMode: latest.responseMode,
      reportCount: ordered.length,
      yesCount: ordered.filter((report) => report.answer === "yes").length,
      noCount: ordered.filter((report) => report.answer === "no").length,
      answeredCount: ordered.filter((report) => report.answer === "answered").length,
      unsureCount: ordered.filter((report) => report.answer === "unsure").length,
      signal: reportSignal(ordered),
      lastReportedAt: latest.reportedAt,
      recentAnswers: ordered.slice(0, 3).map((report) => ({
        answer: report.answer,
        ...(report.answerNote ? { answerNote: report.answerNote } : {}),
        reportedAt: report.reportedAt,
        sourceMode: report.sourceMode,
      })),
    };
  }).sort((a, b) => b.lastReportedAt.localeCompare(a.lastReportedAt));
}
