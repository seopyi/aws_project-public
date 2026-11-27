"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { ApiFailure } from "@/lib/api-error";
import { translate, translateApiFailure } from "@/lib/i18n";
import { buildStaffCommunication, visibleStaffQuestions, type StaffCommunication } from "@/lib/menu-experience";
import { hasSelectedAllergies } from "@/lib/profile-condition-summary";
import type { JudgedMenu, PlaceReportAnswer, PlaceReportSourceMode, Profile } from "@/lib/types";

export const REPORTER_TOKEN_KEY = "eatsafe-place-reporter-v1";
let volatileReporterToken = "";

function reporterToken(): string {
  try {
    const stored = window.localStorage.getItem(REPORTER_TOKEN_KEY);
    if (stored) return stored;
    const created = crypto.randomUUID();
    window.localStorage.setItem(REPORTER_TOKEN_KEY, created);
    return created;
  } catch {
    if (!volatileReporterToken) volatileReporterToken = crypto.randomUUID();
    return volatileReporterToken;
  }
}

export interface PlaceReportContext {
  placeId: string;
  placeName: string;
  sourceMode: PlaceReportSourceMode;
  onSaved?: () => void;
}

/**
 * 메뉴 기반 카드(`menu`)와 입장 전 매장 카드(`card`)를 같은 화면으로 보여준다.
 * 둘 다 직원 확인을 돕는 도구이지 안전 판정이 아니라는 점이 동일하기 때문이다.
 */
export function StaffCommunicationCard({ menu, card: prebuilt, profile, headerLabel, reporting, onClose }: {
  menu?: JudgedMenu;
  card?: StaffCommunication;
  profile: Profile;
  headerLabel?: string;
  reporting?: PlaceReportContext;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const card = useMemo(() => prebuilt ?? (menu ? buildStaffCommunication(menu, profile) : null), [menu, prebuilt, profile]);
  const [copied, setCopied] = useState(false);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [answerNote, setAnswerNote] = useState("");
  const [askedInPerson, setAskedInPerson] = useState(false);
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState("");
  const [savedQuestionIds, setSavedQuestionIds] = useState<string[]>([]);
  const [answersByQuestion, setAnswersByQuestion] = useState<Record<string, PlaceReportAnswer>>({});
  const [pendingQuestionIds, setPendingQuestionIds] = useState<string[]>([]);
  const visibleQuestions = visibleStaffQuestions(card?.questions ?? [], answersByQuestion);
  const activeQuestion = visibleQuestions.find((question) => question.id === activeQuestionId);
  const travelerCopy = card ? profile.language === "ja"
    ? { title: card.titleJa, condition: card.conditionJa, questions: visibleQuestions.map((question) => question.ja), caution: card.cautionJa }
    : profile.language === "zh"
      ? { title: card.titleZh, condition: card.conditionZh, questions: visibleQuestions.map((question) => question.zh), caution: card.cautionZh }
      : { title: card.titleEn, condition: card.conditionEn, questions: visibleQuestions.map((question) => question.en), caution: card.cautionEn }
    : null;
  const [conditionLabelKo, ...conditionPartsKo] = card?.conditionKo.split(":") ?? [];
  const conditionItemsKo = conditionPartsKo.join(":").trim().split(" · ").filter(Boolean);

  function koreanAnswerLabel(answer: PlaceReportAnswer): string {
    if (answer === "yes") return t("staff.answerYesKo");
    if (answer === "no") return t("staff.answerNoKo");
    return t("staff.answerUnsureKo");
  }

  function travelerAnswerLabel(answer: PlaceReportAnswer): string {
    const travelerLanguage = profile.language === "ko" ? "en" : profile.language;
    if (answer === "yes") return translate(travelerLanguage, "staff.answerYes");
    if (answer === "no") return translate(travelerLanguage, "staff.answerNo");
    return translate(travelerLanguage, "staff.unsure");
  }

  async function copyCard() {
    if (!card) return;
    const text = [card.titleKo, card.conditionKo, ...visibleQuestions.map((question) => `• ${question.ko}`), card.cautionKo, "", travelerCopy!.title, travelerCopy!.condition, ...travelerCopy!.questions.map((question) => `• ${question}`), travelerCopy!.caution].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function selectQuestion(questionId: string) {
    setActiveQuestionId(questionId);
    setAnswerNote("");
    setAskedInPerson(false);
    setReportNotice("");
  }

  async function saveAnswer(question: StaffCommunication["questions"][number], answer: PlaceReportAnswer, confirmedInPerson: boolean) {
    if (!card) return;
    if (!reporting) {
      setAnswersByQuestion((current) => ({ ...current, [question.id]: answer }));
      setSavedQuestionIds((current) => [...new Set([...current, question.id])]);
      setPendingQuestionIds((current) => current.filter((id) => id !== question.id));
      setReportNotice(t("staff.localOnly"));
      return;
    }
    if (!confirmedInPerson) {
      setReportNotice(t("staff.askFirst"));
      return;
    }
    if (question.responseMode === "open" && answer === "answered" && !answerNote.trim()) {
      setReportNotice(t("staff.noteRequired"));
      return;
    }

    setSavingQuestionId(question.id);
    setReportNotice("");
    try {
      const response = await fetch(`/api/places/${encodeURIComponent(reporting.placeId)}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeName: reporting.placeName,
          questionId: question.id,
          questionKo: question.ko,
          questionEn: question.en,
          responseMode: question.responseMode,
          answer,
          answerNote,
          sourceMode: reporting.sourceMode,
          askedInPerson: true,
          reporterToken: reporterToken(),
        }),
      });
      const result = (await response.json()) as { error?: string; updatedExisting?: boolean };
      if (!response.ok) throw new ApiFailure(result.error);
      setAnswersByQuestion((current) => ({ ...current, [question.id]: answer }));
      setSavedQuestionIds((current) => [...new Set([...current, question.id])]);
      setPendingQuestionIds((current) => current.filter((id) => id !== question.id));
      setReportNotice(t(result.updatedExisting ? "staff.updated" : "staff.created"));
      setAnswerNote("");
      reporting.onSaved?.();
    } catch (error) {
      setReportNotice(translateApiFailure(language, error, "staff.saveFailed"));
    } finally {
      setSavingQuestionId(null);
    }
  }

  function selectDirectAnswer(questionId: string, answer: PlaceReportAnswer) {
    const hiddenDependentIds = card?.questions
      .filter((question) => question.revealWhen?.questionId === questionId && question.revealWhen.answer !== answer)
      .map((question) => question.id) ?? [];
    setAnswersByQuestion((current) => {
      const next = { ...current, [questionId]: answer };
      hiddenDependentIds.forEach((id) => delete next[id]);
      return next;
    });
    setPendingQuestionIds((current) => [...new Set([...current.filter((id) => !hiddenDependentIds.includes(id)), questionId])]);
    setSavedQuestionIds((current) => current.filter((id) => !hiddenDependentIds.includes(id)));
    setReportNotice("");
  }

  async function saveSelectedAnswers() {
    if (!card) return;
    for (const questionId of pendingQuestionIds.filter((id) => visibleQuestions.some((question) => question.id === id))) {
      const question = visibleQuestions.find((item) => item.id === questionId);
      const answer = answersByQuestion[questionId];
      if (question && answer) await saveAnswer(question, answer, true);
    }
  }

  if (!hasSelectedAllergies(profile) || !card) return null;

  return <div className="staff-card-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="staff-card" role="dialog" aria-modal="true" aria-labelledby="staff-card-title" onMouseDown={(event) => event.stopPropagation()}>
      <header><span>{headerLabel ?? t("staff.defaultHeader")}</span><button type="button" onClick={onClose} aria-label={t("staff.close")}>×</button></header>
      <div className="staff-card-korean">
        <small>{t("staff.cardName")} · {t("staff.koreanForStaff")}</small>
        <h2 id="staff-card-title">{card.titleKo}</h2>
        <section className="staff-condition" aria-label={conditionLabelKo}>
          <span>⚠</span>
          <div><small>{conditionLabelKo}</small><div>{conditionItemsKo.map((item) => <b key={item}>{item}</b>)}</div></div>
        </section>
        <ol>{visibleQuestions.map((question, index) => {
          const selectedAnswer = answersByQuestion[question.id];
          const saving = savingQuestionId === question.id;
          return <li className={[activeQuestionId === question.id ? "selected" : "", selectedAnswer ? "answered" : ""].filter(Boolean).join(" ")} key={question.id}>
            <span>{index + 1}</span>
            <div>
              <b>{question.ko}</b>
              {question.responseMode === "yes-no" ? <>
                <small className="staff-answer-help">{t("staff.directAnswerHelpKo")}</small>
                <div className="staff-direct-answers" role="group" aria-label={`${question.ko} ${t("staff.directAnswerAriaKo")}`}>
                  <button className="yes" type="button" aria-pressed={selectedAnswer === "yes"} onClick={() => selectDirectAnswer(question.id, "yes")} disabled={saving}><strong>O</strong><span>{t("staff.answerYesKo")}</span></button>
                  <button className="no" type="button" aria-pressed={selectedAnswer === "no"} onClick={() => selectDirectAnswer(question.id, "no")} disabled={saving}><strong>X</strong><span>{t("staff.answerNoKo")}</span></button>
                  <button className="unsure" type="button" aria-pressed={selectedAnswer === "unsure"} onClick={() => selectDirectAnswer(question.id, "unsure")} disabled={saving}><strong>?</strong><span>{t("staff.answerUnsureKo")}</span></button>
                </div>
                {selectedAnswer && <strong className={`staff-selected-answer ${selectedAnswer}`} role="status">{t("staff.selectedAnswerKo", { answer: koreanAnswerLabel(selectedAnswer) })}</strong>}
              </> : <button type="button" onClick={() => selectQuestion(question.id)}>{t(savedQuestionIds.includes(question.id) ? "staff.saved" : "staff.record")}</button>}
            </div>
          </li>;
        })}</ol>
        <button className="staff-save-answers" type="button" onClick={() => void saveSelectedAnswers()} disabled={pendingQuestionIds.length === 0 || savingQuestionId !== null || !visibleQuestions.filter((question) => question.responseMode === "yes-no").every((question) => answersByQuestion[question.id])}>{t("staff.saveAnswer")}</button>
        <p>{card.cautionKo}</p>
        {reportNotice && <small className="visitor-report-notice" role="status">{reportNotice}</small>}
      </div>
      {activeQuestion?.responseMode === "open" && <section className="visitor-report-form" aria-label={t("staff.reportAria")}>
        <header><span>📝</span><div><strong>{t("staff.reportTitle")}</strong><small>{t("staff.reportHelp")}</small></div></header>
        <p>{activeQuestion.ko}</p>
        <textarea value={answerNote} onChange={(event) => setAnswerNote(event.target.value)} maxLength={240} placeholder={t(activeQuestion.responseMode === "open" ? "staff.openPlaceholder" : "staff.notePlaceholder")}/>
        <label><input type="checkbox" checked={askedInPerson} onChange={(event) => setAskedInPerson(event.target.checked)}/><span>{t("staff.confirmAsked")}</span></label>
        <div className={`visitor-report-actions ${activeQuestion.responseMode}`}>
          <button type="button" onClick={() => void saveAnswer(activeQuestion, "answered", askedInPerson)} disabled={savingQuestionId === activeQuestion.id}>{t("staff.saveAnswer")}</button>
          <button className="unsure" type="button" onClick={() => void saveAnswer(activeQuestion, "unsure", askedInPerson)} disabled={savingQuestionId === activeQuestion.id}>{t("staff.unsure")}</button>
        </div>
        <em>{t("staff.reportDisclaimer")}</em>
      </section>}
      <details className="staff-card-english">
        <summary>{t("staff.travelerTranslation")}</summary>
        <h3>{travelerCopy!.title}</h3>
        <strong>{travelerCopy!.condition}</strong>
        <ul>{travelerCopy!.questions.map((question, index) => {
          const visibleQuestion = visibleQuestions[index];
          const selectedAnswer = answersByQuestion[visibleQuestion?.id ?? ""];
          return <li key={visibleQuestion?.id ?? index}><span>{question}</span>{selectedAnswer && <strong className={selectedAnswer}>{travelerAnswerLabel(selectedAnswer)}</strong>}</li>;
        })}</ul>
        <p>{travelerCopy!.caution}</p>
      </details>
      <footer><button type="button" onClick={() => void copyCard()}>{t(copied ? "staff.copied" : "staff.copy")}</button><small>{t("staff.disclaimer")}</small></footer>
    </section>
  </div>;
}
