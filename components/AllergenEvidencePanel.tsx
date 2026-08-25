"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { AllergenAnalysis, AllergenFinding, JudgedMenu, Profile } from "@/lib/types";
import { evidenceLabelKey, evidenceLimitationKey } from "@/lib/evidence-policy";
import { iuisProteinPresentation } from "@/lib/iuis-display";
import { summarizePersonalAllergenRisk } from "@/lib/personal-allergen-summary";

const sourceLabels: Record<string, string> = {
  "rda-menugen": "농진청 메뉴젠",
  "mfds-c002": "C002 보조",
  "who-iuis": "WHO/IUIS",
  "ingredient-db": "Ingredient DB",
  taxonomy: "공식 19종",
};

function FindingList({ findings }: { findings: AllergenFinding[] }) {
  const { t } = useI18n();
  return <div className="finding-list">
    {findings.slice(0, 8).map((finding) => <article className="finding" key={finding.allergen}>
      <div className="finding-summary">
        <span className={`likelihood ${finding.likelihood}`}>{t(finding.likelihood === "high" ? "evidence.high" : "evidence.possible")}</span>
        <strong>{finding.labelKo}<small>{finding.labelEn} · {t("evidence.score", { score: Math.round(finding.score * 100) })}</small></strong>
      </div>
      <ul>{finding.evidence.slice(0, 3).map((item) => <li key={`${item.source}-${item.detail}`}><b>{item.label}</b><span>{item.detail}</span></li>)}</ul>
      {finding.standardDetails.length > 0 && <div className="iuis-details">
        <b>{t("evidence.protein")}</b>
        {finding.standardDetails.slice(0, 3).map((detail) => {
          const protein = iuisProteinPresentation(finding.allergen, detail);
          return <a href={detail.officialUrl} target="_blank" rel="noreferrer" key={`${detail.name}-${detail.officialUrl}`}><strong>{protein.title}</strong><span>{protein.standardCode} · {protein.technical}{protein.mass ? ` · ${protein.mass}` : ""}</span></a>;
        })}
      </div>}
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
    <div className="evidence-heading"><div><span>{panelTone === "safe" ? "✓" : panelTone === "avoid" ? "!" : panelTone === "info" ? "i" : "?"}</span><div><h3 id="allergen-evidence-title">{t("evidence.title")}</h3><p>{t("evidence.lead")}</p></div></div>{summary && <small>{t("evidence.warningCount", { count: summary.matchingFindings.length })}</small>}</div>
    <div className={`evidence-scope-row ${menu.evidence.level}`}><span>{t("evidence.levelTitle")}</span><div><strong>{t(evidenceLabelKey(menu.evidence.level))}</strong><p>{t(evidenceLimitationKey(menu.evidence.level))}</p></div></div>
    {!canCompareKnownConflicts && <div className="restaurant-warning"><span>?</span><p><strong>{t("evidence.unverifiedWarning")}</strong>{t(evidenceLimitationKey(menu.evidence.level))}</p></div>}
    {canCompareKnownConflicts && !analysis && !error && <div className="evidence-loading"><span/><p>{t("evidence.loading")}</p></div>}
    {canCompareKnownConflicts && error && <div className="evidence-error">{t("evidence.error", { error })}</div>}
    {canCompareKnownConflicts && analysis && summary && <>
      <div className={`personal-allergen-summary ${summary.tone}`} role="status"><span>{summary.icon}</span><div><strong>{summary.title}</strong><p>{summary.description}</p></div></div>

      {summary.matchingFindings.length > 0 && <section className="personal-allergen-matches" aria-label={t("evidence.matchesAria")}><h4>{t("evidence.matches")}</h4><FindingList findings={summary.matchingFindings}/></section>}

      <details className="ingredient-allergen-reference">
        <summary><span>{t("evidence.reference")}</span><small>{t("evidence.referenceCount", { count: summary.referenceFindings.length })}</small></summary>
        {summary.referenceFindings.length === 0 ? <p>{t("evidence.referenceEmpty")}</p> : <FindingList findings={summary.referenceFindings}/>}
      </details>

      <details className="evidence-technical">
        <summary>{t("evidence.limits")}</summary>
        <div className="source-row">{analysis.sources.map((source) => <span className={`source-chip ${source.mode} ${source.healthy ? "healthy" : "unhealthy"}`} title={source.message} key={source.id}><i>{!source.healthy ? "!" : source.mode === "live" ? "●" : source.mode === "fixture" ? "◐" : "✓"}</i>{sourceLabels[source.id] ?? source.name}</span>)}</div>
        {analysis.sources.some((source) => !source.healthy) && <div className="evidence-source-warning"><strong>{t("evidence.liveCheck")}</strong>{analysis.sources.filter((source) => !source.healthy).map((source) => <span key={source.id}>{source.name}: {source.message}</span>)}</div>}
        <div className="restaurant-warning"><span>i</span><p><strong>{t(menu.verifiedAt ? "evidence.verifiedWarning" : "evidence.unverifiedWarning")}</strong>{t("evidence.limitBody")}</p></div>
      </details>
    </>}
  </section>;
}
