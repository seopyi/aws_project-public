"use client";

import { PlaceAnswerHistory } from "@/components/PlaceAnswerHistory";
import { useI18n } from "@/components/I18nProvider";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { RISK_LEVEL_META, allergenLabelKo, dietLabelKo } from "@/lib/cuisine-risk";
import type { RestaurantRecommendation, SeoulTourismRestaurantCandidate } from "@/lib/restaurant-types";
import {
  allergyName,
  distanceLabel,
  isOfficialDisclosureType,
  localizedPublicMenu,
  riskHelperKeys,
  riskLabelKeys,
  type PinRiskAssessment,
  type RestaurantBasis,
} from "@/components/nearby/restaurant-risk";

interface RestaurantDetailDrawerProps {
  selected: RestaurantRecommendation;
  risk: PinRiskAssessment | null;
  basis: RestaurantBasis;
  datasetCandidate: SeoulTourismRestaurantCandidate | null;
  reportRevision: number;
  onClose(): void;
  onMakeCard(): void;
  onSelectDatasetCandidate(sourceRestaurantId: string): void;
}

export function RestaurantDetailDrawer({
  selected,
  risk,
  basis,
  datasetCandidate,
  reportRevision,
  onClose,
  onMakeCard,
  onSelectDatasetCandidate,
}: RestaurantDetailDrawerProps) {
  const { t, currency, date, language } = useI18n();

  return <>
    <button className="drawer-scrim" type="button" onClick={onClose} aria-label={t("nearby.detailClose")}/>
    <article className="restaurant-bottom-sheet drawer" aria-label={t("nearby.detailAria", { name: selected.place.placeName })}>
      <div className="sheet-handle"/>
      <button className="drawer-close" type="button" onClick={onClose} aria-label={t("common.close")}>×</button>
      <header><div><h2>{selected.place.placeName}</h2><p>{selected.place.roadAddressName || selected.place.addressName}</p>{selected.place.phone && <a href={`tel:${selected.place.phone}`}>{selected.place.phone}</a>}</div><strong>{distanceLabel(selected.place.distanceMeters)}</strong></header>
      <div className={`evidence-scope-row source-evidence ${basis.kind}`}>
        <span aria-hidden="true">{basis.icon}</span>
        <div><small>{t("nearby.evidenceGuideTitle")}</small><strong>{t(basis.titleKey)}</strong><p>{t(basis.bodyKey)}</p></div>
      </div>
      {risk && <section className={`place-risk-panel ${risk.level}`} aria-label={t("nearby.preEntry")}>
        <header>
          <span className="risk-dial" aria-hidden="true">{RISK_LEVEL_META[risk.level].icon}</span>
          <div><strong>{t(riskLabelKeys[risk.level])}</strong><small>{t(riskHelperKeys[risk.level])}</small></div>
          <b>{t("nearby.checkCount", { count: risk.checkCount })}</b>
        </header>
        <p className="risk-basis">{t(risk.basisKey)}</p>
        {risk.conflictingAllergens.length > 0 && <div className="risk-chip-row"><small>{t("nearby.overlap")}</small><div>{risk.conflictingAllergens.map((allergen) => <i className="conflict" key={allergen}>{allergenLabelKo(allergen)}</i>)}</div></div>}
        {risk.hiddenConflicts.length > 0 && <div className="risk-chip-row"><small>{t("nearby.hidden")}</small><div>{risk.hiddenConflicts.map((allergen) => <i className="hidden-item" key={allergen}>{allergenLabelKo(allergen)}</i>)}</div></div>}
        {risk.conflictingDiets.length > 0 && <div className="risk-chip-row"><small>{t("nearby.dietConflict")}</small><div>{risk.conflictingDiets.map((diet) => <i className="diet" key={diet}>{dietLabelKo(diet)}</i>)}</div></div>}
        {risk.rule && <div className="risk-signature-question"><span aria-hidden="true">💬</span><p>{risk.rule.signatureQuestion.ko}</p></div>}
        {risk.chain && <div className={`chain-record ${risk.chain.dataStatus}`}><span aria-hidden="true">{risk.chain.dataStatus === "published" ? "◫" : "◌"}</span><div><strong>{risk.chain.brand} · {t(risk.chain.dataStatus === "published" ? "nearby.hqPublished" : "nearby.hqMissing")}</strong><small>{risk.chain.sourceLabel}{risk.chain.dataAsOf ? ` · ${t("nearby.asOf", { date: risk.chain.dataAsOf })}` : ""}</small></div></div>}
        <button className="place-card-button" type="button" onClick={onMakeCard}>💬 {t("nearby.makeCard")}</button>
        <small className="risk-disclaimer">{t("nearby.risk.disclaimer")}</small>
      </section>}
      <PlaceAnswerHistory placeId={selected.place.id} revision={reportRevision}/>
      {selected.linkStatus === "kakao-place-id" ? <>
        <div className="menu-verification-line"><span>✓</span><p><strong>{selected.menuSourceKey ? t(selected.menuSourceKey) : t("nearby.menuSource.placeDatabase")}</strong>{selected.menuVerifiedAt && t("nearby.verifiedLink", { date: date(selected.menuVerifiedAt) })}</p></div>
        <div className="nearby-menu-list">{selected.menus.map((menu) => {
          const verdict = menu.verdict;
          const label = verdict === "candidate" ? t("nearby.menuCandidate")
            : verdict === "avoid" ? t("nearby.menuContains", { items: [...menu.matchedAllergens.map((allergen) => allergyName(allergen)), ...menu.matchedFoodAllergens.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id)].join("·") })
            : t("nearby.menuUnknown");
          return <div className={`nearby-menu-row ${verdict}`} key={menu.id}><span className="menu-verdict-icon">{verdict === "candidate" ? "✓" : verdict === "avoid" ? "!" : "?"}</span><span><strong>{menu.name}<small>{menu.nameEn}</small></strong><em>{label}</em></span><b>{currency(menu.price)}</b></div>;
        })}</div>
      </> : (selected.linkStatus === "franchise-branch-exact" || selected.linkStatus === "official-brand-reference") && selected.brandDisclosure ? <>
        <section className="public-dataset-match brand-disclosure">
          <span aria-hidden="true">◫</span><div><strong>{t(selected.brandDisclosure.sourceType === "official-provided-workbook" ? "nearby.brandOfficialProvidedTitle" : isOfficialDisclosureType(selected.brandDisclosure.sourceType) ? "nearby.brandDataTitle" : "nearby.brandProvidedDataTitle", { brand: selected.brandDisclosure.brandName })}</strong><p>{t(selected.brandDisclosure.sourceType === "official-provided-workbook" ? "nearby.brandOfficialProvidedBody" : isOfficialDisclosureType(selected.brandDisclosure.sourceType) ? "nearby.brandDataBody" : "nearby.brandProvidedDataBody")}</p><small>{t(selected.brandDisclosure.sourceType === "official-provided-workbook" || !isOfficialDisclosureType(selected.brandDisclosure.sourceType) ? "nearby.referenceLoadedAt" : "nearby.asOf", { date: selected.brandDisclosure.dataAsOf })} · {t("nearby.brandMenuCount", { count: selected.brandDisclosure.totalMenuCount })}</small>{selected.brandDisclosure.sourceUrl && <a href={selected.brandDisclosure.sourceUrl} target="_blank" rel="noreferrer">{t("nearby.openBrandSource")}</a>}</div>
        </section>
        <div className="nearby-menu-list">{selected.menus.slice(0, 12).map((menu) => {
          const label = menu.verdict === "avoid"
            ? t("nearby.menuContains", { items: [...menu.matchedAllergens.map((allergen) => allergyName(allergen)), ...menu.matchedFoodAllergens.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id)].join("·") })
            : t(selected.brandDisclosure!.sourceType === "official-provided-workbook" ? "nearby.brandOfficialProvidedMenuUnknown" : isOfficialDisclosureType(selected.brandDisclosure!.sourceType) ? "nearby.brandMenuUnknown" : "nearby.brandProvidedMenuUnknown");
          return <div className={`nearby-menu-row ${menu.verdict}`} key={menu.id}><span className="menu-verdict-icon">{menu.verdict === "avoid" ? "!" : "?"}</span><span><strong>{menu.name}<small>{menu.nameEn}</small></strong><em>{label}</em></span></div>;
        })}</div>
        <small className="public-menu-disclaimer">{t("nearby.brandDataDisclaimer", { count: Math.min(selected.menus.length, 12), total: selected.brandDisclosure.totalMenuCount })}</small>
      </> : datasetCandidate ? <>
        <section className="public-dataset-match">
          <span aria-hidden="true">◎</span><div><strong>{t(selected.datasetMatch?.status === "exact" ? "nearby.publicDataExactTitle" : "nearby.publicDataTitle")}</strong><p>{t(selected.datasetMatch?.status === "exact" ? "nearby.publicDataExactBody" : selected.datasetMatch?.status === "suggested" ? "nearby.publicDataSuggestedBody" : "nearby.publicDataAmbiguousBody")}</p><small>{datasetCandidate.regionKo}{datasetCandidate.branchKo ? ` · ${datasetCandidate.branchKo}` : ""} · {t("nearby.publicMenuCount", { count: datasetCandidate.menuCount })}{datasetCandidate.sourceDataVersion ? ` · ${t("nearby.asOf", { date: datasetCandidate.sourceDataVersion })}` : ""}</small></div>
        </section>
        {selected.datasetMatch?.status !== "exact" && (selected.datasetMatch?.candidates.length ?? 0) > 1 && <section className="public-candidate-picker" aria-label={t("nearby.publicCandidatesAria")}>
          <strong>{t("nearby.publicCandidatesTitle")}</strong>
          <div>{selected.datasetMatch!.candidates.map((candidate, index) => <button className={candidate.sourceRestaurantId === datasetCandidate.sourceRestaurantId ? "selected" : ""} type="button" onClick={() => onSelectDatasetCandidate(candidate.sourceRestaurantId)} key={candidate.sourceRestaurantId}><b>{index === 0 ? t("nearby.publicBest") : `${index + 1}`}</b><span>{candidate.nameKo}{candidate.branchKo ? ` · ${candidate.branchKo}` : ""}<small>{candidate.regionKo ?? t("nearby.publicRegionUnknown")} · {t("nearby.publicMenuCount", { count: candidate.menuCount })}</small></span></button>)}</div>
        </section>}
        <div className="public-menu-list">{datasetCandidate.menus.map((menu) => {
          const localized = localizedPublicMenu(menu, language);
          return <div className="public-menu-row" key={menu.sourceMenuId}><span>?</span><div><strong>{localized.name}</strong>{localized.name !== menu.nameKo && <small>{menu.nameKo}</small>}{localized.description && <p>{localized.description}</p>}</div></div>;
        })}</div>
        <small className="public-menu-disclaimer">{t(selected.datasetMatch?.status === "exact" ? "nearby.publicExactMenuDisclaimer" : "nearby.publicMenuDisclaimer")}</small>
      </> : <div className="no-menu-database"><span>?</span><div><strong>{t("nearby.noMenuTitle")}</strong><p>{t("nearby.noMenuBody")}</p></div></div>}
      <div className="restaurant-sheet-actions"><a href={selected.place.placeUrl} target="_blank" rel="noreferrer">{t("nearby.openKakao")}</a>{selected.linkStatus === "kakao-place-id" && <span>{t("nearby.crossContact")}</span>}</div>
    </article>
  </>;
}
