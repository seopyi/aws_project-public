"use client";

import { useEffect, useState } from "react";
import type { AllergenAnalysis, AllergenFinding, JudgedMenu, Profile } from "@/lib/types";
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
  return <div className="finding-list">
    {findings.slice(0, 8).map((finding) => <article className="finding" key={finding.allergen}>
      <div className="finding-summary">
        <span className={`likelihood ${finding.likelihood}`}>{finding.likelihood === "high" ? "포함 근거 높음" : "포함 가능성"}</span>
        <strong>{finding.labelKo}<small>{finding.labelEn} · 근거 점수 {Math.round(finding.score * 100)}%</small></strong>
      </div>
      <ul>{finding.evidence.slice(0, 3).map((item) => <li key={`${item.source}-${item.detail}`}><b>{item.label}</b><span>{item.detail}</span></li>)}</ul>
      {finding.standardDetails.length > 0 && <div className="iuis-details">
        <b>관련 단백질 상세</b>
        {finding.standardDetails.slice(0, 3).map((detail) => {
          const protein = iuisProteinPresentation(finding.allergen, detail);
          return <a href={detail.officialUrl} target="_blank" rel="noreferrer" key={`${detail.name}-${detail.officialUrl}`}><strong>{protein.title}</strong><span>{protein.standardCode} · {protein.technical}{protein.mass ? ` · ${protein.mass}` : ""}</span></a>;
        })}
      </div>}
    </article>)}
  </div>;
}

export function AllergenEvidencePanel({ menu, profile, dataMode }: { menu: JudgedMenu; profile: Profile; dataMode: "fixture" | "live" }) {
  const [analysis, setAnalysis] = useState<AllergenAnalysis | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setAnalysis(null);
    setError("");
    fetch("/api/allergens/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dishName: menu.name, ingredients: menu.ingredients.map((item) => item.name), dataMode }),
    }).then(async (response) => {
      const data = (await response.json()) as { analysis?: AllergenAnalysis; error?: string };
      if (!response.ok || !data.analysis) throw new Error(data.error ?? "근거 분석 실패");
      if (!cancelled) setAnalysis(data.analysis);
    }).catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "근거 분석 실패"); });
    return () => { cancelled = true; };
  }, [menu, dataMode]);

  const summary = analysis ? summarizePersonalAllergenRisk(menu, profile, analysis.findings) : null;
  const panelTone = summary?.tone ?? (menu.verdict === "safe" ? "safe" : menu.verdict === "avoid" ? "avoid" : "ask");

  return <section className={`allergen-evidence ${panelTone}`} aria-labelledby="allergen-evidence-title">
    <div className="evidence-heading"><div><span>{panelTone === "safe" ? "✓" : panelTone === "avoid" ? "!" : panelTone === "info" ? "i" : "?"}</span><div><h3 id="allergen-evidence-title">내 조건과 알레르겐 비교</h3><p>음식의 성분 근거와 내가 피해야 할 항목을 나눠서 보여드려요.</p></div></div>{summary && <small>내 경고 {summary.matchingFindings.length}개</small>}</div>
    {!analysis && !error && <div className="evidence-loading"><span/><p>메뉴젠·C002·WHO/IUIS 근거를 결합하고 있어요.</p></div>}
    {error && <div className="evidence-error">근거를 불러오지 못했어요: {error}</div>}
    {analysis && summary && <>
      <div className={`personal-allergen-summary ${summary.tone}`} role="status"><span>{summary.icon}</span><div><strong>{summary.title}</strong><p>{summary.description}</p></div></div>

      {summary.matchingFindings.length > 0 && <section className="personal-allergen-matches" aria-label="내 알레르기와 겹치는 항목"><h4>내 알레르기 경고</h4><FindingList findings={summary.matchingFindings}/></section>}

      <details className="ingredient-allergen-reference">
        <summary><span>원재료 알레르겐 참고</span><small>{summary.referenceFindings.length}개 · 내 알레르기 경고 아님</small></summary>
        {summary.referenceFindings.length === 0 ? <p>추가로 표시할 원재료 알레르겐 근거가 없어요.</p> : <FindingList findings={summary.referenceFindings}/>} 
      </details>

      <details className="evidence-technical">
        <summary>데이터 출처와 분석 한계</summary>
        <div className="source-row">{analysis.sources.map((source) => <span className={`source-chip ${source.mode} ${source.healthy ? "healthy" : "unhealthy"}`} title={source.message} key={source.id}><i>{!source.healthy ? "!" : source.mode === "live" ? "●" : source.mode === "fixture" ? "◐" : "✓"}</i>{sourceLabels[source.id] ?? source.name}</span>)}</div>
        {analysis.sources.some((source) => !source.healthy) && <div className="evidence-source-warning"><strong>실연동 확인 필요</strong>{analysis.sources.filter((source) => !source.healthy).map((source) => <span key={source.id}>{source.name}: {source.message}</span>)}</div>}
        <div className="restaurant-warning"><span>i</span><p><strong>{menu.verifiedAt ? "확인 이후 변경·교차오염은 주문 전 다시 확인해 주세요." : "실제 식당 레시피 확인이 필요합니다."}</strong>메뉴젠은 표준 음식·재료 정보, C002는 가공제품 사례이며 WHO/IUIS는 단백질 표준명입니다. 이 매장의 현재 원재료와 교차오염을 보증하지 않습니다.</p></div>
      </details>
    </>}
  </section>;
}
