"use client";

import { PointerEvent as ReactPointerEvent, useCallback, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { StaffCommunicationCard } from "@/components/StaffCommunicationCard";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { RISK_LEVEL_META, allergenLabelKo, dietLabelKo, type PlaceRiskAssessment } from "@/lib/cuisine-risk";
import { buildPlaceCommunication } from "@/lib/menu-experience";
import { hasSelectedAllergies } from "@/lib/profile-condition-summary";
import type { Profile } from "@/lib/types";
import { EvidenceGuide, RiskLegend } from "@/components/nearby/NearbyEvidenceGuides";
import { RestaurantDetailDrawer } from "@/components/nearby/RestaurantDetailDrawer";
import { RestaurantMap } from "@/components/nearby/RestaurantMap";
import { useNearbyRestaurantSearch } from "@/components/nearby/useNearbyRestaurantSearch";
import { allergyName, distanceLabel, recommendationPinRisk, restaurantBasis, type RiskMap } from "@/components/nearby/restaurant-risk";

type ListSheetSnap = "collapsed" | "peek" | "expanded";

export function NearbyRestaurantExplorer({ profile, locationSharingAllowed, onAllowLocationSharing, onEditAllergies }: {
  profile: Profile;
  locationSharingAllowed: boolean;
  onAllowLocationSharing(): void;
  onEditAllergies(): void;
}) {
  const { t, language } = useI18n();
  const [datasetRestaurantByPlace, setDatasetRestaurantByPlace] = useState<Record<string, string>>({});
  const [placeCardId, setPlaceCardId] = useState<string | null>(null);
  const [reportRevision, setReportRevision] = useState(0);
  // 지도를 고정한 뒤로는 상세를 목록 아래에 이어 붙이지 않고 목록 위에 덮는 서랍으로 띄운다.
  // 그래서 지도 포커스(selectedId)와 서랍 열림(sheetId)을 분리한다. 검색 직후에는 목록이 가려지면 안 된다.
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [listSheetSnap, setListSheetSnap] = useState<ListSheetSnap>("collapsed");
  const listElement = useRef<HTMLDivElement>(null);
  const listSheetDragStart = useRef<number | null>(null);
  const listSheetDidDrag = useRef(false);
  const onResultsChanged = useCallback((revealResults: boolean) => {
    setDatasetRestaurantByPlace({});
    setSheetId(null);
    if (revealResults) setListSheetSnap("peek");
    listElement.current?.scrollTo({ top: 0 });
  }, []);
  const search = useNearbyRestaurantSearch({
    profile,
    language,
    locationSharingAllowed,
    t,
    onAllowLocationSharing,
    onResultsChanged,
  });
  const {
    query,
    setQuery,
    response,
    selectedId,
    setSelectedId,
    loading,
    locating,
    usingCurrentLocation,
    error,
    submit,
    useCurrentLocation,
  } = search;

  const openPlace = useCallback((id: string) => { setSelectedId(id); setSheetId(id); }, []);

  function startListSheetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    listSheetDragStart.current = event.clientY;
    listSheetDidDrag.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function shiftListSheetByDrag(distance: number) {
    if (distance < 0) {
      setListSheetSnap((snap) => snap === "collapsed" ? "peek" : "expanded");
    } else {
      setListSheetSnap((snap) => snap === "expanded" ? "peek" : "collapsed");
    }
  }

  function moveListSheetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = listSheetDragStart.current;
    if (start === null) return;
    const distance = event.clientY - start;
    if (Math.abs(distance) <= 28) return;
    listSheetDidDrag.current = true;
    listSheetDragStart.current = null;
    shiftListSheetByDrag(distance);
  }

  function finishListSheetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = listSheetDragStart.current;
    listSheetDragStart.current = null;
    if (start === null) return;
    const distance = event.clientY - start;
    listSheetDidDrag.current = Math.abs(distance) > 8;
    if (Math.abs(distance) > 28) shiftListSheetByDrag(distance);
  }

  function cancelListSheetDrag() {
    listSheetDragStart.current = null;
    listSheetDidDrag.current = false;
  }

  function toggleListSheet() {
    if (listSheetDidDrag.current) {
      listSheetDidDrag.current = false;
      return;
    }
    setListSheetSnap((snap) => snap === "collapsed" ? "peek" : snap === "peek" ? "expanded" : "peek");
  }

  const focused = response?.recommendations.find((recommendation) => recommendation.place.id === selectedId) ?? null;
  const selected = response?.recommendations.find((recommendation) => recommendation.place.id === sheetId) ?? null;
  const selectedDatasetCandidate = selected?.datasetMatch?.candidates.find((candidate) =>
    candidate.sourceRestaurantId === datasetRestaurantByPlace[selected.place.id])
    ?? selected?.datasetMatch?.candidates[0]
    ?? null;
  const allergyLabels = useMemo(() => [...new Set([
    ...(response?.intent.allergies ?? profile.allergies).map((allergen) => allergyName(allergen)),
    ...(response?.intent.foodAllergens ?? profile.foodAllergens ?? []).map((sourceId) => FOOD_ALLERGEN_BY_ID.get(sourceId)?.labelKo ?? sourceId),
  ])], [profile.allergies, profile.foodAllergens, response]);

  // 자연어 검색에서 이번 검색에만 감지한 알레르기도 상세 등급과 질문 카드에 동일하게 반영한다.
  const activeProfile = useMemo<Profile>(() => ({
    ...profile,
    allergies: response?.intent.allergies ?? profile.allergies,
    foodAllergens: response?.intent.foodAllergens ?? profile.foodAllergens ?? [],
  }), [profile, response]);
  const hasActiveAllergies = hasSelectedAllergies(activeProfile);

  // 카카오 카테고리만으로 만드는 입장 전 스크리닝 레이어. 매장 레시피 확인이 아니므로 회피·확인만 말한다.
  const risks = useMemo<RiskMap>(() => new Map((response?.recommendations ?? []).map((recommendation) => [recommendation.place.id, recommendationPinRisk(recommendation, activeProfile)])), [activeProfile, response]);
  const selectedRisk = selected ? risks.get(selected.place.id) ?? null : null;
  const selectedBasis = selected ? restaurantBasis(selected) : null;
  const placeCardTarget = placeCardId ? response?.recommendations.find((recommendation) => recommendation.place.id === placeCardId) ?? null : null;
  const placeCard = useMemo(() => {
    const risk = placeCardTarget ? risks.get(placeCardTarget.place.id) : undefined;
    return hasActiveAllergies && placeCardTarget && risk ? buildPlaceCommunication(placeCardTarget.place, risk, activeProfile) : null;
  }, [activeProfile, hasActiveAllergies, placeCardTarget, risks]);
  const riskSummary = (risk: PlaceRiskAssessment) => {
    if (risk.level === "few-checks") return t("nearby.pin.officialHelp");
    if (risk.level === "many-checks") return t("nearby.pin.checkHelp");
    const items = [...new Set([...risk.conflictingAllergens.map(allergenLabelKo), ...risk.conflictingDiets.map(dietLabelKo)])].join("·");
    return items ? t("nearby.risk.conflict", { items }) : t("nearby.pin.allergenHelp");
  };

  return <section className="nearby-layout" data-list-sheet={listSheetSnap}>
    {/* 지도는 화면 전체에 유지하고 결과 목록은 지도 위로 올라오는 스냅형 패널로 겹친다. */}
    <div className="nearby-pinned">
      <header className="nearby-hero">
        <div><span className="eyebrow">NEARBY FOOD MATCH</span><h1>{t("nearby.title")}</h1></div>
        <div className="nearby-hero-tools">
          <button className="location-button" type="button" onClick={useCurrentLocation} disabled={locating}><span>⌖</span><small>{t("nearby.currentLocation")}</small><strong>{locating ? t("nearby.locating") : t(usingCurrentLocation ? "nearby.myLocation" : "nearby.demoLocation")}</strong></button>
        </div>
      </header>

      <form className="restaurant-search" onSubmit={submit}>
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("nearby.searchAria")}/>
        <button type="submit" disabled={loading}>{t(loading ? "common.searching" : "common.search")}</button>
      </form>

      <RiskLegend/>

      <div className="nearby-map-frame">
        {response && response.recommendations.length > 0
          ? <RestaurantMap recommendations={response.recommendations} risks={risks} selectedId={selectedId} center={response.center} onSelect={openPlace}/>
          : <div className="map-placeholder">{t(loading ? "nearby.mapFinding" : "nearby.mapEmpty")}</div>}
        {focused && <span className="map-focus-chip"><strong>{focused.place.placeName}</strong>{distanceLabel(focused.place.distanceMeters)}</span>}
      </div>
    </div>

    <div className="nearby-scroll" id="nearby-results-sheet" ref={listElement}>
      <button
        className="nearby-sheet-grabber"
        type="button"
        aria-expanded={listSheetSnap !== "collapsed"}
        aria-controls="nearby-results-sheet"
        aria-label={t("nearby.results", { keyword: response?.intent.keyword ?? query, count: response?.recommendations.length ?? 0 })}
        onClick={toggleListSheet}
        onPointerDown={startListSheetDrag}
        onPointerMove={moveListSheetDrag}
        onPointerUp={finishListSheetDrag}
        onPointerCancel={cancelListSheetDrag}
      ><span/></button>
      <div className="nearby-control-card">
        <div className="active-allergy-row">
          <div><small>{t("nearby.activeAllergies")}</small>{allergyLabels.length ? allergyLabels.map((label) => <span key={label}>{label}</span>) : <span className="empty">{t("common.notSelected")}</span>}</div>
          <button type="button" onClick={onEditAllergies}>{t("nearby.editProfile")}</button>
        </div>
        {response?.intent.inferredAllergies.length ? <p className="intent-note">{t("nearby.inferred", { allergens: response.intent.inferredAllergies.map((allergen) => allergyName(allergen)).join("·") })} <strong>{response.intent.keyword}</strong></p> : null}
      </div>

      {error && <div className="nearby-error" role="alert"><span>!</span><div><strong>{t("nearby.errorTitle")}</strong><p>{error}</p></div></div>}

      {response && <>
        <div className="recommendation-heading"><div><span className="source-signal live">KAKAO</span><h2>{t("nearby.results", { keyword: response.intent.keyword, count: response.recommendations.length })}</h2></div><small>{t("nearby.sort")}</small></div>
        <EvidenceGuide/>
        <div className="restaurant-recommendation-list">
          {response.recommendations.map((recommendation, index) => {
            const active = selectedId === recommendation.place.id;
            const risk = risks.get(recommendation.place.id);
            const riskMeta = risk ? RISK_LEVEL_META[risk.level] : undefined;
            const basis = restaurantBasis(recommendation);
            const publicCandidate = recommendation.datasetMatch?.candidates[0];
            const publicLinked = recommendation.linkStatus === "seoul-tourism-exact";
            const brandLinked = (recommendation.linkStatus === "franchise-branch-exact" || recommendation.linkStatus === "official-brand-reference") && recommendation.brandDisclosure;
            return <button className={`restaurant-recommendation ${active ? "selected" : ""} ${recommendation.recommendation}`} type="button" onClick={() => openPlace(recommendation.place.id)} key={recommendation.place.id}>
              <span className={`restaurant-rank ${risk?.level ?? ""}`}>{riskMeta?.icon ?? index + 1}</span>
              <span className="restaurant-copy"><strong>{recommendation.place.placeName}<small>{distanceLabel(recommendation.place.distanceMeters)}</small></strong>
                {risk && riskMeta && <span className="risk-line"><i className={`risk-badge ${risk.level}`}>{riskSummary(risk)}</i></span>}
                <span className={`restaurant-source-summary ${basis.kind}`}>
                  <i aria-hidden="true">{basis.icon}</i>
                  <span><b>{t(basis.titleKey)}</b><small>{t(basis.bodyKey)}</small></span>
                </span>
                {recommendation.linkStatus === "kakao-place-id" ? <span className="restaurant-counts"><b>{t("nearby.checkable", { count: recommendation.checkableMenuCount })}</b><em>{t("nearby.excluded", { conditions: allergyLabels.join("·") || t("common.notSelected"), count: recommendation.excludedMenuCount })}</em><strong>{t("nearby.candidates", { count: recommendation.candidateMenuCount })}</strong>{recommendation.unknownMenuCount > 0 && <small>{t("nearby.unknown", { count: recommendation.unknownMenuCount })}</small>}</span>
                  : brandLinked ? <span className="public-menu-summary"><b>{t("nearby.brandMenuCount", { count: recommendation.brandDisclosure!.totalMenuCount })}</b></span>
                  : publicLinked && publicCandidate ? <span className="public-menu-summary"><b>{t("nearby.publicMenuCount", { count: publicCandidate.menuCount })}</b></span>
                  : null}
              </span>
              <span className="focus-arrow">{t("nearby.openEvidence")}</span>
            </button>;
          })}
        </div>
        </>}
    </div>

    {selected && selectedBasis && <RestaurantDetailDrawer
      selected={selected}
      risk={selectedRisk}
      basis={selectedBasis}
      datasetCandidate={selectedDatasetCandidate}
      reportRevision={reportRevision}
      onClose={() => setSheetId(null)}
      onMakeCard={() => hasActiveAllergies ? setPlaceCardId(selected.place.id) : onEditAllergies()}
      onSelectDatasetCandidate={(sourceRestaurantId) => setDatasetRestaurantByPlace((current) => ({ ...current, [selected.place.id]: sourceRestaurantId }))}
    />}

    {placeCard && placeCardTarget && <StaffCommunicationCard
      card={placeCard}
      profile={activeProfile}
      headerLabel={t("nearby.showStaff")}
      reporting={{
        placeId: placeCardTarget.place.id,
        placeName: placeCardTarget.place.placeName,
        sourceMode: "live",
        onSaved: () => setReportRevision((value) => value + 1),
      }}
      onClose={() => setPlaceCardId(null)}
    />}
  </section>;
}
