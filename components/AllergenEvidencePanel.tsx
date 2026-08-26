"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { AllergenAnalysis, AllergenFinding, JudgedMenu, Profile } from "@/lib/types";
import { evidenceLabelKey, evidenceLimitationKey } from "@/lib/evidence-policy";
import { summarizePersonalAllergenRisk } from "@/lib/personal-allergen-summary";

function FindingList({ findings }: { findings: AllergenFinding[] }) {
  const { t } = useI18n();
  return <div className="finding-list">
    {findings.slice(0, 8).map((finding) => <article className="finding" key={finding.allergen}>
      <div className="finding-summary">
        <span className={`likelihood ${finding.likelihood}`}>{t(finding.likelihood === "high" ? "evidence.high" : "evidence.possible")}</span>
        <strong>{finding.labelKo}<small>{finding.labelEn} · {t("evidence.score", { score: Math.round(finding.score * 100) })}</small></strong>
      </div>
      <ul>{finding.evidence.slice(0, 3).map((item) => <li key={`${item.source}-${item.detail}`}><b>{item.label}</b><span>{item.detail}</span></li>)}</ul>
    </article>)}
  </div>;
}

export function AllergenEvidencePanel({ menu, profile, dataMode }: { menu: JudgedMenu; profile: Profile; dataMode: "fixture" | "live" }) {
  const { t } = useI18n();
  const [analysis, setAnalysis] = useState<AllergenAnalysis | null>(null);
  const [error, setError] = useState("");
  const canCompareKnownConflicts = menu.evidence.capabilities.canCompareKnownConflicts;

  useEffect(() => {
    let cancelled = false;
    setAnalysis(null);
    setError("");
    if (!canCompareKnownConflicts) return () => { cancelled = true; };
    fetch("/api/allergens/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dishName: menu.name, ingredients: menu.ingredients.map((item) => item.name), dataMode }),
    }).then(async (response) => {
      const data = (await response.json()) as { analysis?: AllergenAnalysis; error?: string };
      if (!response.ok || !data.analysis) throw new Error(data.error ?? t("evidence.fetchFailed"));
      if (!cancelled) setAnalysis(data.analysis);
    }).catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : t("evidence.fetchFailed")); });
    return () => { cancelled = true; };
  }, [menu, dataMode, canCompareKnownConflicts, t]);

  const summary = analysis ? summarizePersonalAllergenRisk(menu, profile, analysis.findings) : null;
  const panelTone = summary?.tone ?? (menu.verdict === "safe" ? "safe" : menu.verdict === "avoid" ? "avoid" : "ask");

  return <section className={`allergen-evidence ${panelTone}`} aria-labelledby="allergen-evidence-title">
    <div className="evidence-heading"><div><span>{panelTone === "safe" ? "✓" : panelTone === "avoid" ? "!" : panelTone === "info" ? "i" : "△"}</span><div><h3 id="allergen-evidence-title">{t("evidence.title")}</h3><p>{t("evidence.lead")}</p></div></div>{summary && summary.matchingFindings.length > 0 && <small>{t("evidence.warningCount", { count: summary.matchingFindings.length })}</small>}</div>
    <div className={`evidence-scope-row ${menu.evidence.level}`}><div><strong>{t(evidenceLabelKey(menu.evidence.level))}</strong><p>{t(evidenceLimitationKey(menu.evidence.level))}</p></div></div>
    {!canCompareKnownConflicts && <div className="restaurant-warning"><p><strong>{t("evidence.unverifiedWarning")}</strong>{t(evidenceLimitationKey(menu.evidence.level))}</p></div>}
    {canCompareKnownConflicts && !analysis && !error && <div className="evidence-loading"><span/><p>{t("evidence.loadingSimple")}</p></div>}
    {canCompareKnownConflicts && error && <div className="evidence-error">{t("evidence.error", { error })}</div>}
    {canCompareKnownConflicts && analysis && summary && <>
      <div className={`personal-allergen-summary ${summary.tone}`} role="status"><span>{summary.icon}</span><div><strong>{summary.title}</strong><p>{summary.description}</p></div></div>

      {summary.matchingFindings.length > 0 && <section className="personal-allergen-matches" aria-label={t("evidence.matchesAria")}><h4>{t("evidence.matches")}</h4><FindingList findings={summary.matchingFindings}/></section>}

      <details className="ingredient-allergen-reference">
        <summary><span>{t("evidence.reference")}</span><small>{t("evidence.referenceCount", { count: summary.referenceFindings.length })}</small></summary>
        {summary.referenceFindings.length === 0 ? <p>{t("evidence.referenceEmpty")}</p> : <FindingList findings={summary.referenceFindings}/>}
      </details>

    </>}
  </section>;
}
