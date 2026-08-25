import assert from "node:assert/strict";
import test from "node:test";
import { createPlaceReport, normalizePlaceReportDraft, summarizePlaceReports } from "@/lib/place-reports";
import type { PlaceQuestionReportDraft } from "@/lib/types";

const baseDraft: PlaceQuestionReportDraft = {
  placeId: "159703437",
  placeName: "테스트 식당",
  questionId: "place:shared-equipment",
  questionKo: "같은 조리도구를 함께 사용하나요?",
  questionEn: "Are shared utensils used?",
  responseMode: "yes-no",
  answer: "yes",
  sourceMode: "live",
  askedInPerson: true,
};

test("직원에게 직접 들은 답변만 현장 기록으로 정규화한다", () => {
  assert.throws(() => normalizePlaceReportDraft({ ...baseDraft, askedInPerson: false }), /IN_PERSON_CONFIRMATION_REQUIRED/);
  assert.throws(() => normalizePlaceReportDraft({ ...baseDraft, responseMode: "open", answer: "answered", answerNote: "" }), /ANSWER_NOTE_REQUIRED/);

  const normalized = normalizePlaceReportDraft({ ...baseDraft, answerNote: "  같은 튀김기를 쓴다고 했어요.  " });
  assert.equal(normalized.answerNote, "같은 튀김기를 쓴다고 했어요.");
  assert.equal(normalized.askedInPerson, true);
});

test("최근 30일 답변만 집계하고 답변이 엇갈리면 mixed로 표시한다", () => {
  const reports = [
    createPlaceReport(baseDraft, "a", "1", new Date("2026-08-20T10:00:00.000Z")),
    createPlaceReport(baseDraft, "b", "2", new Date("2026-08-19T10:00:00.000Z")),
    createPlaceReport({ ...baseDraft, answer: "no" }, "c", "3", new Date("2026-08-18T10:00:00.000Z")),
    createPlaceReport(baseDraft, "expired", "4", new Date("2026-06-01T10:00:00.000Z")),
  ];
  const [summary] = summarizePlaceReports(reports, baseDraft.placeId, new Date("2026-08-21T00:00:00.000Z"));
  assert.equal(summary.reportCount, 3);
  assert.equal(summary.yesCount, 2);
  assert.equal(summary.noCount, 1);
  assert.equal(summary.signal, "mixed");
  assert.equal(summary.recentAnswers.length, 3);
});

test("네 명 중 세 명의 예/아니오 답변이 같을 때만 대체로 일치로 요약한다", () => {
  const reports = [
    createPlaceReport(baseDraft, "a", "1", new Date("2026-08-20T10:00:00.000Z")),
    createPlaceReport(baseDraft, "b", "2", new Date("2026-08-19T10:00:00.000Z")),
    createPlaceReport(baseDraft, "c", "3", new Date("2026-08-18T10:00:00.000Z")),
    createPlaceReport({ ...baseDraft, answer: "no" }, "d", "4", new Date("2026-08-17T10:00:00.000Z")),
  ];
  const [summary] = summarizePlaceReports(reports, baseDraft.placeId, new Date("2026-08-21T00:00:00.000Z"));
  assert.equal(summary.signal, "consistent");
  assert.equal(summary.reportCount, 4);
});

test("서술형 직원 답변은 일치율이나 안전 확률로 계산하지 않는다", () => {
  const openDraft: PlaceQuestionReportDraft = {
    ...baseDraft,
    questionId: "cuisine:gukbap:signature",
    questionKo: "육수를 무엇으로 우렸나요?",
    questionEn: "What is the broth made from?",
    responseMode: "open",
    answer: "answered",
    answerNote: "돼지뼈로 우린다고 했어요.",
  };
  const [summary] = summarizePlaceReports(
    [createPlaceReport(openDraft, "a", "1", new Date("2026-08-20T10:00:00.000Z"))],
    openDraft.placeId,
    new Date("2026-08-21T00:00:00.000Z"),
  );
  assert.equal(summary.signal, "descriptive");
  assert.equal(summary.answeredCount, 1);
  assert.equal(summary.recentAnswers[0].answerNote, "돼지뼈로 우린다고 했어요.");
});
