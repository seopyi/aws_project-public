"use client";

import { FormEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { PlaceAnswerHistory } from "@/components/PlaceAnswerHistory";
import { StaffCommunicationCard } from "@/components/StaffCommunicationCard";
import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import { RISK_LEVEL_META, allergenLabelKo, assessPlaceRisk, dietLabelKo, type PlaceRiskAssessment } from "@/lib/cuisine-risk";
import { ApiFailure } from "@/lib/api-error";
import { translateApiFailure, type TranslationKey } from "@/lib/i18n";
import { buildPlaceCommunication } from "@/lib/menu-experience";
import type { AppLanguage, MenuDisclosureSourceType, Profile } from "@/lib/types";
import type { KakaoPlace, RestaurantRecommendation, RestaurantRecommendationResponse, SeoulTourismMenuPreview } from "@/lib/restaurant-types";

type Coordinates = { latitude: number; longitude: number };
type ListSheetSnap = "collapsed" | "peek" | "expanded";

type KakaoPosition = object;
type KakaoMapInstance = {
  panTo(position: KakaoPosition): void;
  relayout(): void;
  setBounds(bounds: KakaoBounds, paddingTop?: number, paddingRight?: number, paddingBottom?: number, paddingLeft?: number): void;
};
type KakaoBounds = { extend(position: KakaoPosition): void };
type KakaoMarkerInstance = { setMap(map: KakaoMapInstance | null): void };
type KakaoOverlayInstance = { setMap(map: KakaoMapInstance | null): void; setZIndex(zIndex: number): void };
type KakaoMapsApi = {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => KakaoPosition;
  LatLngBounds: new () => KakaoBounds;
  Map: new (element: HTMLElement, options: { center: KakaoPosition; level: number }) => KakaoMapInstance;
  Marker: new (options: { map: KakaoMapInstance; position: KakaoPosition; title: string; clickable?: boolean }) => KakaoMarkerInstance;
  CustomOverlay: new (options: { map: KakaoMapInstance; position: KakaoPosition; content: HTMLElement; xAnchor: number; yAnchor: number; zIndex: number }) => KakaoOverlayInstance;
  event: { addListener(target: object, event: string, listener: () => void): void };
};

declare global {
  interface Window { kakao?: { maps: KakaoMapsApi } }
}

const DEFAULT_COORDINATES: Coordinates = { latitude: 37.497942, longitude: 127.027621 };
let kakaoScriptPromise: Promise<KakaoMapsApi> | undefined;

function loadKakaoMaps(javascriptKey: string, errorMessage: string): Promise<KakaoMapsApi> {
  if (window.kakao?.maps) return new Promise((resolve) => window.kakao!.maps.load(() => resolve(window.kakao!.maps)));
  if (kakaoScriptPromise) return kakaoScriptPromise;
  kakaoScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(javascriptKey)}&autoload=false`;
    script.async = true;
    // 카카오맵 서비스가 꺼져 있거나 도메인이 미등록이면 sdk.js 대신 오류 JSON이 내려와 window.kakao가 비어 있다.
    script.onload = () => {
      if (!window.kakao?.maps) { reject(new Error(errorMessage)); return; }
      window.kakao.maps.load(() => resolve(window.kakao!.maps));
    };
    script.onerror = () => reject(new Error(errorMessage));
    document.head.appendChild(script);
  });
  // 실패한 프로미스를 캐시에 남기면 재시도가 영구히 막힌다.
  kakaoScriptPromise.catch(() => { kakaoScriptPromise = undefined; });
  return kakaoScriptPromise;
}

function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`;
}

function allergyName(id: string) {
  return ALLERGEN_BY_ID.get(id as Parameters<typeof ALLERGEN_BY_ID.get>[0])?.labelKo ?? id;
}

function localizedPublicMenu(menu: SeoulTourismMenuPreview, language: AppLanguage) {
  if (language === "en") return { name: menu.nameEn ?? menu.nameKo, description: menu.descriptionEn ?? menu.descriptionKo };
  if (language === "ja") return { name: menu.nameJa ?? menu.nameEn ?? menu.nameKo, description: menu.descriptionJa ?? menu.descriptionEn ?? menu.descriptionKo };
  if (language === "zh") return { name: menu.nameZhCn ?? menu.nameZhTw ?? menu.nameEn ?? menu.nameKo, description: menu.descriptionZhCn ?? menu.descriptionZhTw ?? menu.descriptionEn ?? menu.descriptionKo };
  return { name: menu.nameKo, description: menu.descriptionKo };
}

type RiskMap = Map<string, PinRiskAssessment>;

const riskLabelKeys: Record<PlaceRiskAssessment["level"], TranslationKey> = {
  "few-checks": "nearby.pin.official",
  "many-checks": "nearby.pin.check",
  "avoid-suggested": "nearby.pin.allergen",
};

const riskHelperKeys: Record<PlaceRiskAssessment["level"], TranslationKey> = {
  "few-checks": "nearby.pin.officialHelp",
  "many-checks": "nearby.pin.checkHelp",
  "avoid-suggested": "nearby.pin.allergenHelp",
};

type RestaurantBasis = {
  kind: "official" | "provided" | "menu-known" | "place-only";
  icon: string;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
};

function isOfficialDisclosureType(sourceType: MenuDisclosureSourceType) {
  return sourceType === "official-url"
    || sourceType === "official-capture"
    || sourceType === "official-provided-workbook";
}

function restaurantBasis(recommendation: RestaurantRecommendation): RestaurantBasis {
  if (recommendation.evidence.level === "restaurant-verified" || recommendation.evidence.level === "official-brand") {
    return { kind: "official", icon: "✓", titleKey: "nearby.evidenceGuideOfficial", bodyKey: "nearby.evidenceBasisOfficialBody" };
  }
  if (recommendation.evidence.level === "brand-reference-unverified") {
    return { kind: "provided", icon: "▤", titleKey: "nearby.evidenceGuideProvided", bodyKey: "nearby.evidenceBasisProvidedBody" };
  }
  if (recommendation.linkStatus === "seoul-tourism-exact" || recommendation.linkStatus === "kakao-place-id") {
    return { kind: "menu-known", icon: "≡", titleKey: "nearby.evidenceGuidePublic", bodyKey: "nearby.evidenceBasisMenuBody" };
  }
  if (recommendation.datasetMatch && recommendation.datasetMatch.candidates.length > 0) {
    return { kind: "menu-known", icon: "≡", titleKey: "nearby.evidenceGuidePublic", bodyKey: "nearby.evidenceBasisMenuBody" };
  }
  return { kind: "place-only", icon: "?", titleKey: "nearby.evidenceGuidePlaceOnly", bodyKey: "nearby.evidenceBasisPlaceOnlyBody" };
}

/**
 * 지도 핀은 카테고리 스크리닝이 아니라 "이 식당에 어떤 근거가 연결됐는가"를 나타낸다.
 * 문구는 화면이 앱 언어로 고르므로 여기서는 번역 키만 정한다.
 */
type PinRiskAssessment = PlaceRiskAssessment & { basisKey: TranslationKey };

function recommendationPinRisk(recommendation: RestaurantRecommendation, profile: Profile): PinRiskAssessment {
  const categoryAssessment = assessPlaceRisk(recommendation.place, profile);
  const matchedAllergens = [...new Set(recommendation.menus.flatMap((menu) => menu.matchedAllergens))];
  const matchedFoodAllergens = [...new Set(recommendation.menus.flatMap((menu) => menu.matchedFoodAllergens))];
  const hasPersonalConflict = matchedAllergens.length > 0 || matchedFoodAllergens.length > 0;
  const hasOfficialDisclosure = recommendation.evidence.level === "restaurant-verified"
    || recommendation.evidence.level === "official-brand"
    || Boolean(recommendation.brandDisclosure && isOfficialDisclosureType(recommendation.brandDisclosure.sourceType));

  return {
    ...categoryAssessment,
    level: hasPersonalConflict ? "avoid-suggested" : hasOfficialDisclosure ? "few-checks" : "many-checks",
    conflictingAllergens: matchedAllergens,
    hiddenConflicts: [],
    conflictingDiets: [],
    checkCount: new Set([...matchedAllergens, ...matchedFoodAllergens]).size,
    basisKey: hasPersonalConflict
      ? "nearby.pin.basisConflict"
      : hasOfficialDisclosure
        ? "nearby.pin.basisOfficial"
        : "nearby.pin.basisReference",
  };
}

function RiskLegend() {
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

function EvidenceGuide() {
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

function LiveKakaoMap({ places, risks, selectedId, center, onSelect }: { places: KakaoPlace[]; risks: RiskMap; selectedId: string | null; center: Coordinates; onSelect(id: string): void }) {
  const { t } = useI18n();
  const mapElement = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<KakaoMapsApi | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unconfigured" | "error">("loading");
  const [errorReason, setErrorReason] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/kakao/config", { cache: "no-store" })
      .then(async (response) => response.json() as Promise<{ configured: boolean; javascriptKey?: string }>)
      .then(async (config) => {
        if (!config.configured || !config.javascriptKey) {
          if (active) setStatus("unconfigured");
          return;
        }
        const maps = await loadKakaoMaps(config.javascriptKey, t("nearby.mapErrorBody"));
        if (active) { setApi(maps); setStatus("ready"); }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setErrorReason(cause instanceof Error ? cause.message : "");
        setStatus("error");
      });
    return () => { active = false; };
  }, []);

  const mapInstance = useRef<KakaoMapInstance | null>(null);
  const pins = useRef(new Map<string, { pin: HTMLButtonElement; overlay: KakaoOverlayInstance; position: KakaoPosition }>());
  const centeredId = useRef<string | null>(null);
  // 지도가 화면 위에 고정돼 있으므로 선택할 때마다 지도를 다시 만들면 매번 깜빡인다. 콜백은 ref로 넘겨 생성 효과에서 뺀다.
  const selectHandler = useRef(onSelect);
  useEffect(() => { selectHandler.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!api || !mapElement.current || places.length === 0) return;
    mapElement.current.replaceChildren();
    const map = new api.Map(mapElement.current, { center: new api.LatLng(places[0].latitude, places[0].longitude), level: 4 });
    mapInstance.current = map;
    centeredId.current = places[0].id;
    const markers: KakaoMarkerInstance[] = [new api.Marker({ map, position: new api.LatLng(center.latitude, center.longitude), title: t("nearby.currentLocation") })];
    const bounds = new api.LatLngBounds();
    bounds.extend(new api.LatLng(center.latitude, center.longitude));

    // 기본 마커 대신 커스텀 오버레이를 쓰는 이유는 확인 항목 등급을 핀 자체에 색으로 얹기 위해서다.
    const created = new Map<string, { pin: HTMLButtonElement; overlay: KakaoOverlayInstance; position: KakaoPosition }>();
    for (const place of places) {
      const position = new api.LatLng(place.latitude, place.longitude);
      bounds.extend(position);
      const risk = risks.get(place.id);
      const meta = risk ? RISK_LEVEL_META[risk.level] : undefined;
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = `kakao-risk-pin ${risk?.level ?? "unknown"}`;
      pin.setAttribute("aria-label", `${place.placeName}${meta ? ` · ${t(riskLabelKeys[risk!.level])}` : ""}`);
      const icon = document.createElement("i");
      icon.textContent = meta?.icon ?? "?";
      const name = document.createElement("small");
      name.textContent = place.placeName;
      pin.append(icon, name);
      pin.addEventListener("click", () => selectHandler.current(place.id));
      created.set(place.id, { pin, overlay: new api.CustomOverlay({ map, position, content: pin, xAnchor: .5, yAnchor: 1, zIndex: 4 }), position });
    }
    pins.current = created;

    window.setTimeout(() => {
      map.relayout();
      map.setBounds(bounds, 64, 76, 116, 76);
    }, 0);
    return () => {
      markers.forEach((marker) => marker.setMap(null));
      created.forEach(({ overlay }) => overlay.setMap(null));
      pins.current = new Map();
      mapInstance.current = null;
      centeredId.current = null;
    };
  }, [api, center.latitude, center.longitude, places, risks]);

  // 선택 반영은 지도를 다시 만들지 않고 핀 상태와 시점만 바꾼다.
  useEffect(() => {
    const map = mapInstance.current;
    const activeId = pins.current.has(selectedId ?? "") ? selectedId : places[0]?.id;
    if (!map || !activeId) return;
    pins.current.forEach(({ pin, overlay }, id) => {
      pin.classList.toggle("selected", id === activeId);
      overlay.setZIndex(id === activeId ? 8 : 4);
    });
    const active = pins.current.get(activeId);
    if (active && centeredId.current !== activeId) {
      centeredId.current = activeId;
      map.panTo(active.position);
    }
  }, [places, selectedId]);

  if (status === "unconfigured") return <div className="map-unavailable"><span>🗺️</span><strong>{t("nearby.mapKeyTitle")}</strong><p>{t("nearby.mapKeyBody")}</p></div>;
  if (status === "error") return <div className="map-unavailable error"><span>!</span><strong>{t("nearby.mapErrorTitle")}</strong><p>{errorReason || t("nearby.mapErrorBody")}</p></div>;
  return <div className="live-kakao-map" ref={mapElement} aria-label={t("nearby.mapAria")}>{status === "loading" && <div className="map-loading">{t("nearby.mapLoading")}</div>}</div>;
}

function RestaurantMap({ recommendations, risks, selectedId, center, onSelect }: { recommendations: RestaurantRecommendation[]; risks: RiskMap; selectedId: string | null; center: Coordinates; onSelect(id: string): void }) {
  // 지도 생성 효과가 매 렌더마다 다시 돌지 않도록 배열 신원을 유지한다.
  const places = useMemo(() => recommendations.map((recommendation) => recommendation.place), [recommendations]);
  return <LiveKakaoMap places={places} risks={risks} selectedId={selectedId} center={center} onSelect={onSelect}/>;
}

export function NearbyRestaurantExplorer({ profile, locationSharingAllowed, onAllowLocationSharing, onEditAllergies }: {
  profile: Profile;
  locationSharingAllowed: boolean;
  onAllowLocationSharing(): void;
  onEditAllergies(): void;
}) {
  const { t, currency, date, language } = useI18n();
  const [query, setQuery] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates>(DEFAULT_COORDINATES);
  const [usingCurrentLocation, setUsingCurrentLocation] = useState(false);
  const [response, setResponse] = useState<RestaurantRecommendationResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [datasetRestaurantByPlace, setDatasetRestaurantByPlace] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [placeCardId, setPlaceCardId] = useState<string | null>(null);
  const [reportRevision, setReportRevision] = useState(0);
  // 지도를 고정한 뒤로는 상세를 목록 아래에 이어 붙이지 않고 목록 위에 덮는 서랍으로 띄운다.
  // 그래서 지도 포커스(selectedId)와 서랍 열림(sheetId)을 분리한다. 검색 직후에는 목록이 가려지면 안 된다.
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [listSheetSnap, setListSheetSnap] = useState<ListSheetSnap>("collapsed");
  const listElement = useRef<HTMLDivElement>(null);
  const listSheetDragStart = useRef<number | null>(null);
  const listSheetDidDrag = useRef(false);

  async function search(options?: { coordinates?: Coordinates; query?: string; revealResults?: boolean }) {
    const activeCoordinates = options?.coordinates ?? coordinates;
    const activeQuery = options?.query ?? query;
    setLoading(true);
    setError("");
    try {
      const apiResponse = await fetch("/api/restaurants/recommend", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: activeQuery,
          latitude: activeCoordinates.latitude,
          longitude: activeCoordinates.longitude,
          allergies: profile.allergies,
          foodAllergens: profile.foodAllergens ?? [],
        }),
      });
      const data = (await apiResponse.json()) as RestaurantRecommendationResponse & { error?: string };
      if (!apiResponse.ok) throw new ApiFailure(data.error);
      setResponse(data);
      setSelectedId(data.recommendations[0]?.place.id ?? null);
      setDatasetRestaurantByPlace({});
      setSheetId(null);
      if (options?.revealResults) setListSheetSnap("peek");
      listElement.current?.scrollTo({ top: 0 });
    } catch (reason) {
      setResponse(null);
      setSelectedId(null);
      setDatasetRestaurantByPlace({});
      setSheetId(null);
      if (options?.revealResults) setListSheetSnap("peek");
      setError(translateApiFailure(language, reason, "nearby.fetchFailed"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void search(); }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void search({ revealResults: true });
  }

  function useCurrentLocation() {
    if (!locationSharingAllowed) {
      if (!window.confirm(t("nearby.locationConfirm"))) return;
      onAllowLocationSharing();
    }
    if (!navigator.geolocation) {
      setError(t("nearby.locationUnsupported"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setCoordinates(next);
      setUsingCurrentLocation(true);
      setLocating(false);
      void search({ coordinates: next, revealResults: true });
    }, () => {
      setLocating(false);
      setError(t("nearby.locationFailed"));
    }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
  }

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

  // 카카오 카테고리만으로 만드는 입장 전 스크리닝 레이어. 매장 레시피 확인이 아니므로 회피·확인만 말한다.
  const risks = useMemo<RiskMap>(() => new Map((response?.recommendations ?? []).map((recommendation) => [recommendation.place.id, recommendationPinRisk(recommendation, activeProfile)])), [activeProfile, response]);
  const selectedRisk = selected ? risks.get(selected.place.id) ?? null : null;
  const selectedBasis = selected ? restaurantBasis(selected) : null;
  const placeCardTarget = placeCardId ? response?.recommendations.find((recommendation) => recommendation.place.id === placeCardId) ?? null : null;
  const placeCard = useMemo(() => {
    const risk = placeCardTarget ? risks.get(placeCardTarget.place.id) : undefined;
    return placeCardTarget && risk ? buildPlaceCommunication(placeCardTarget.place, risk, activeProfile) : null;
  }, [activeProfile, placeCardTarget, risks]);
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
        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("nearby.searchAria")} placeholder={t("nearby.searchPlaceholder")}/>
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

    {selected && selectedBasis && <>
      <button className="drawer-scrim" type="button" onClick={() => setSheetId(null)} aria-label={t("nearby.detailClose")}/>
      <article className="restaurant-bottom-sheet drawer" aria-label={t("nearby.detailAria", { name: selected.place.placeName })}>
        <div className="sheet-handle"/>
        <button className="drawer-close" type="button" onClick={() => setSheetId(null)} aria-label={t("common.close")}>×</button>
        <header><div><h2>{selected.place.placeName}</h2><p>{selected.place.roadAddressName || selected.place.addressName}</p>{selected.place.phone && <a href={`tel:${selected.place.phone}`}>{selected.place.phone}</a>}</div><strong>{distanceLabel(selected.place.distanceMeters)}</strong></header>
        <div className={`evidence-scope-row source-evidence ${selectedBasis.kind}`}>
          <span aria-hidden="true">{selectedBasis.icon}</span>
          <div><small>{t("nearby.evidenceGuideTitle")}</small><strong>{t(selectedBasis.titleKey)}</strong><p>{t(selectedBasis.bodyKey)}</p></div>
        </div>
        {selectedRisk && <section className={`place-risk-panel ${selectedRisk.level}`} aria-label={t("nearby.preEntry")}>
          <header>
            <span className="risk-dial" aria-hidden="true">{RISK_LEVEL_META[selectedRisk.level].icon}</span>
            <div><strong>{t(riskLabelKeys[selectedRisk.level])}</strong><small>{t(riskHelperKeys[selectedRisk.level])}</small></div>
            <b>{t("nearby.checkCount", { count: selectedRisk.checkCount })}</b>
          </header>
          <p className="risk-basis">{t(selectedRisk.basisKey)}</p>
          {selectedRisk.conflictingAllergens.length > 0 && <div className="risk-chip-row"><small>{t("nearby.overlap")}</small><div>{selectedRisk.conflictingAllergens.map((allergen) => <i className="conflict" key={allergen}>{allergenLabelKo(allergen)}</i>)}</div></div>}
          {selectedRisk.hiddenConflicts.length > 0 && <div className="risk-chip-row"><small>{t("nearby.hidden")}</small><div>{selectedRisk.hiddenConflicts.map((allergen) => <i className="hidden-item" key={allergen}>{allergenLabelKo(allergen)}</i>)}</div></div>}
          {selectedRisk.conflictingDiets.length > 0 && <div className="risk-chip-row"><small>{t("nearby.dietConflict")}</small><div>{selectedRisk.conflictingDiets.map((diet) => <i className="diet" key={diet}>{dietLabelKo(diet)}</i>)}</div></div>}
          {selectedRisk.rule && <div className="risk-signature-question"><span aria-hidden="true">💬</span><p>{selectedRisk.rule.signatureQuestion.ko}</p></div>}
          {selectedRisk.chain && <div className={`chain-record ${selectedRisk.chain.dataStatus}`}><span aria-hidden="true">{selectedRisk.chain.dataStatus === "published" ? "◫" : "◌"}</span><div><strong>{selectedRisk.chain.brand} · {t(selectedRisk.chain.dataStatus === "published" ? "nearby.hqPublished" : "nearby.hqMissing")}</strong><small>{selectedRisk.chain.sourceLabel}{selectedRisk.chain.dataAsOf ? ` · ${t("nearby.asOf", { date: selectedRisk.chain.dataAsOf })}` : ""}</small></div></div>}
          <button className="place-card-button" type="button" onClick={() => setPlaceCardId(selected.place.id)}>💬 {t("nearby.makeCard")}</button>
          <small className="risk-disclaimer">{t("nearby.risk.disclaimer")}</small>
        </section>}
        <PlaceAnswerHistory placeId={selected.place.id} revision={reportRevision}/>
        {selected.linkStatus === "kakao-place-id" ? <>
          <div className="menu-verification-line"><span>✓</span><p><strong>{selected.menuSource}</strong>{selected.menuVerifiedAt && t("nearby.verifiedLink", { date: date(selected.menuVerifiedAt) })}</p></div>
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
        </> : selectedDatasetCandidate ? <>
          <section className="public-dataset-match">
            <span aria-hidden="true">◎</span><div><strong>{t(selected.datasetMatch?.status === "exact" ? "nearby.publicDataExactTitle" : "nearby.publicDataTitle")}</strong><p>{t(selected.datasetMatch?.status === "exact" ? "nearby.publicDataExactBody" : selected.datasetMatch?.status === "suggested" ? "nearby.publicDataSuggestedBody" : "nearby.publicDataAmbiguousBody")}</p><small>{selectedDatasetCandidate.regionKo}{selectedDatasetCandidate.branchKo ? ` · ${selectedDatasetCandidate.branchKo}` : ""} · {t("nearby.publicMenuCount", { count: selectedDatasetCandidate.menuCount })}{selectedDatasetCandidate.sourceDataVersion ? ` · ${t("nearby.asOf", { date: selectedDatasetCandidate.sourceDataVersion })}` : ""}</small></div>
          </section>
          {selected.datasetMatch?.status !== "exact" && (selected.datasetMatch?.candidates.length ?? 0) > 1 && <section className="public-candidate-picker" aria-label={t("nearby.publicCandidatesAria")}>
            <strong>{t("nearby.publicCandidatesTitle")}</strong>
            <div>{selected.datasetMatch!.candidates.map((candidate, index) => <button className={candidate.sourceRestaurantId === selectedDatasetCandidate.sourceRestaurantId ? "selected" : ""} type="button" onClick={() => setDatasetRestaurantByPlace((current) => ({ ...current, [selected.place.id]: candidate.sourceRestaurantId }))} key={candidate.sourceRestaurantId}><b>{index === 0 ? t("nearby.publicBest") : `${index + 1}`}</b><span>{candidate.nameKo}{candidate.branchKo ? ` · ${candidate.branchKo}` : ""}<small>{candidate.regionKo ?? t("nearby.publicRegionUnknown")} · {t("nearby.publicMenuCount", { count: candidate.menuCount })}</small></span></button>)}</div>
          </section>}
          <div className="public-menu-list">{selectedDatasetCandidate.menus.map((menu) => {
            const localized = localizedPublicMenu(menu, language);
            return <div className="public-menu-row" key={menu.sourceMenuId}><span>?</span><div><strong>{localized.name}</strong>{localized.name !== menu.nameKo && <small>{menu.nameKo}</small>}{localized.description && <p>{localized.description}</p>}</div></div>;
          })}</div>
          <small className="public-menu-disclaimer">{t(selected.datasetMatch?.status === "exact" ? "nearby.publicExactMenuDisclaimer" : "nearby.publicMenuDisclaimer")}</small>
        </> : <div className="no-menu-database"><span>?</span><div><strong>{t("nearby.noMenuTitle")}</strong><p>{t("nearby.noMenuBody")}</p></div></div>}
        <div className="restaurant-sheet-actions"><a href={selected.place.placeUrl} target="_blank" rel="noreferrer">{t("nearby.openKakao")}</a>{selected.linkStatus === "kakao-place-id" && <span>{t("nearby.crossContact")}</span>}</div>
      </article>
    </>}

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
