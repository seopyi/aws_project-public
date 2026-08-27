"use client";

import { useI18n } from "@/components/I18nProvider";
import { RISK_LEVEL_META } from "@/lib/cuisine-risk";
import { riskHelperKeys, riskLabelKeys } from "@/components/nearby/restaurant-risk";

export function RiskLegend() {
  const { t } = useI18n();
  return <aside className="risk-legend" aria-label={t("nearby.pinLegend")}>
    <strong className="risk-legend-title">{t("nearby.pinLegend")}</strong>
    <div className="risk-legend-items">
      {(Object.keys(RISK_LEVEL_META) as (keyof typeof RISK_LEVEL_META)[]).map((level) => <span className={level} title={t(riskHelperKeys[level])} key={level}>
        <i aria-hidden="true">{RISK_LEVEL_META[level].icon}</i>
        <b>{t(riskLabelKeys[level])}</b>
      </span>)}
    </div>
    <small>{t("nearby.legendHelp")}</small>
  </aside>;
}

export function EvidenceGuide() {
  const { t } = useI18n();
  return <aside className="restaurant-evidence-guide" aria-label={t("nearby.evidenceGuideTitle")}>
    <strong>{t("nearby.evidenceGuideTitle")}</strong>
    <div>
      <span className="official"><i>✓</i>{t("nearby.evidenceGuideOfficial")}</span>
      <span className="provided"><i>▤</i>{t("nearby.evidenceGuideProvided")}</span>
      <span className="menu-known"><i>≡</i>{t("nearby.evidenceGuidePublic")}</span>
      <span className="place-only"><i>?</i>{t("nearby.evidenceGuidePlaceOnly")}</span>
    </div>
    <small>{t("nearby.evidenceGuideDisclaimer")}</small>
  </aside>;
}
