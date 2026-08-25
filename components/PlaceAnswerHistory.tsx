"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { TranslationKey } from "@/lib/i18n";
import type { PlaceQuestionReportSummary, PlaceReportAnswer } from "@/lib/types";

interface PlaceReportResponse {
  windowDays: number;
  totalReports: number;
  summaries: PlaceQuestionReportSummary[];
}

function signalKey(summary: PlaceQuestionReportSummary): TranslationKey {
  if (summary.signal === "mixed") return "history.mixed";
  if (summary.signal === "consistent") return "history.consistent";
  if (summary.signal === "descriptive") return "history.descriptive";
  return "history.sparse";
}

function answerKey(answer: PlaceReportAnswer): TranslationKey {
  if (answer === "yes") return "history.yes";
  if (answer === "no") return "history.no";
  if (answer === "answered") return "history.answered";
  return "history.unsure";
}

export function PlaceAnswerHistory({ placeId, revision = 0 }: { placeId: string; revision?: number }) {
  const { t, date } = useI18n();
  const [data, setData] = useState<PlaceReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/places/${encodeURIComponent(placeId)}/reports`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json()) as PlaceReportResponse & { error?: string };
        if (!response.ok) throw new Error(result.error ?? t("history.fetchFailed"));
        setData(result);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : t("history.fetchFailed"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [placeId, revision]);

  return <section className="place-answer-history" aria-label={t("history.aria")}>
    <header><div><span>{t("history.eyebrow")}</span><strong>{t("history.title")}</strong></div>{data && <b>{t("history.window", { days: data.windowDays, count: data.totalReports })}</b>}</header>
    {loading && <p className="place-answer-state">{t("history.loading")}</p>}
    {error && <p className="place-answer-state error">{error}</p>}
    {!loading && !error && data?.summaries.length === 0 && <div className="place-answer-empty"><span>💬</span><p><strong>{t("history.emptyTitle")}</strong>{t("history.emptyBody")}</p></div>}
    {!loading && !error && data && data.summaries.length > 0 && <div className="place-answer-list">{data.summaries.slice(0, 4).map((summary) => {
      const recent = summary.recentAnswers[0];
      return <article className={summary.signal} key={summary.questionId}>
        <div className="place-answer-question"><strong>{summary.questionKo}</strong><span>{t(signalKey(summary))}</span></div>
        <div className="place-answer-counts">
          {summary.yesCount > 0 && <i>{t("history.yes")} {summary.yesCount}</i>}
          {summary.noCount > 0 && <i>{t("history.no")} {summary.noCount}</i>}
          {summary.answeredCount > 0 && <i>{t("history.explanation")} {summary.answeredCount}</i>}
          {summary.unsureCount > 0 && <i>{t("history.unsure")} {summary.unsureCount}</i>}
        </div>
        {recent && <p><b>{t("history.latest", { answer: t(answerKey(recent.answer)) })}</b>{recent.answerNote && ` · ${recent.answerNote}`}<small>{date(recent.reportedAt)}{recent.sourceMode === "fixture" ? ` · ${t("history.demo")}` : ""}</small></p>}
      </article>;
    })}</div>}
    <small className="place-answer-disclaimer">{t("history.disclaimer")}</small>
  </section>;
}
