"use client";

import { comparisonRegionForLanguage, localized, menuComparison, menuCultureGuide } from "@/lib/menu-experience";
import { useI18n } from "@/components/I18nProvider";
import type { FoodReferenceRegion, MenuItem, Profile } from "@/lib/types";
import type { TranslationKey } from "@/lib/i18n";

const comparisonBasisKeys: Record<FoodReferenceRegion, TranslationKey> = {
  global: "culture.basis.global",
  us: "culture.basis.us",
  jp: "culture.basis.jp",
  cn: "culture.basis.cn",
};

export function MenuCultureGuide({ menu, language }: { menu: MenuItem; language: Profile["language"] }) {
  const { t } = useI18n();
  if (menu.dishKnowledge?.enrichmentStatus === "available" || menu.dishKnowledge?.enrichmentStatus === "recognition-review" || menu.dishKnowledge?.enrichmentStatus === "safety-review") return null;
  const guide = menuCultureGuide(menu);
  const comparisonRegion = comparisonRegionForLanguage(language);
  const sourceKey: TranslationKey = menu.dishKnowledge?.source === "ai-generated" ? "culture.source.ai" : "culture.source.reference";
  return <section className="culture-guide" aria-labelledby="culture-guide-title">
    <div className="culture-guide-heading">
      <div><span aria-hidden="true">🥢</span><div><h3 id="culture-guide-title">{t("culture.title")}</h3><p>{t("culture.lead")}</p></div></div>
      <small>{t(sourceKey)}</small>
    </div>
    <div className="culture-sensory-grid">
      <article><span>👅</span><small>{t("culture.taste")}</small><strong>{localized(guide.taste, language)}</strong></article>
      <article><span>◌</span><small>{t("culture.texture")}</small><strong>{localized(guide.texture, language)}</strong></article>
    </div>
    <div className="culture-comparison"><small>{t("culture.compare")} · {t(comparisonBasisKeys[comparisonRegion])}</small><strong>{menuComparison(guide, language)}</strong></div>
    <h4>{t("culture.howToEat")}</h4>
    <ol>{guide.howToEat.map((step, index) => <li key={`${index}-${step.ko}`}><span>{index + 1}</span>{localized(step, language)}</li>)}</ol>
    <div className="culture-pairing"><span>{t("culture.pairing")}</span><strong>{localized(guide.pairing, language)}</strong></div>
    {guide.orderTip && <div className="culture-order-tip"><span>{t("culture.orderTip")}</span><p>{localized(guide.orderTip, language)}</p></div>}
    <p className="culture-guide-scope">{t("culture.scope")}</p>
  </section>;
}
