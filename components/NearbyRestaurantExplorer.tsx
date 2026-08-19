"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Profile } from "@/lib/types";
import type { KakaoPlace, RestaurantRecommendation, RestaurantRecommendationResponse } from "@/lib/restaurant-types";

type DemoMode = "fixture" | "live";
type Coordinates = { latitude: number; longitude: number };

type KakaoPosition = object;
type KakaoMapInstance = { panTo(position: KakaoPosition): void; setBounds(bounds: object): void; relayout(): void };
type KakaoMarkerInstance = { setMap(map: KakaoMapInstance | null): void };
type KakaoOverlayInstance = { setMap(map: KakaoMapInstance | null): void };
type KakaoBoundsInstance = { extend(position: KakaoPosition): void };
type KakaoMapsApi = {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => KakaoPosition;
  Map: new (element: HTMLElement, options: { center: KakaoPosition; level: number }) => KakaoMapInstance;
  Marker: new (options: { map: KakaoMapInstance; position: KakaoPosition; title: string; clickable?: boolean }) => KakaoMarkerInstance;
  CustomOverlay: new (options: { map: KakaoMapInstance; position: KakaoPosition; content: HTMLElement; xAnchor: number; yAnchor: number; zIndex: number }) => KakaoOverlayInstance;
  LatLngBounds: new () => KakaoBoundsInstance;
  event: { addListener(target: object, event: string, listener: () => void): void };
};

declare global {
  interface Window { kakao?: { maps: KakaoMapsApi } }
}

const DEFAULT_COORDINATES: Coordinates = { latitude: 37.497942, longitude: 127.027621 };
let kakaoScriptPromise: Promise<KakaoMapsApi> | undefined;

function loadKakaoMaps(javascriptKey: string): Promise<KakaoMapsApi> {
  if (window.kakao?.maps) return new Promise((resolve) => window.kakao!.maps.load(() => resolve(window.kakao!.maps)));
  if (kakaoScriptPromise) return kakaoScriptPromise;
  kakaoScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(javascriptKey)}&autoload=false`;
    script.async = true;
    script.onload = () => window.kakao?.maps.load(() => resolve(window.kakao!.maps));
    script.onerror = () => reject(new Error("카카오 지도 스크립트를 불러오지 못했습니다."));
    document.head.appendChild(script);
  });
  return kakaoScriptPromise;
}

function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`;
}

function priceLabel(price: number) {
  return new Intl.NumberFormat("ko-KR").format(price) + "원";
}

function allergyName(id: string) {
  return ALLERGEN_BY_ID.get(id as Parameters<typeof ALLERGEN_BY_ID.get>[0])?.labelKo ?? id;
}

function DemoFocusMap({ places, selectedId, onSelect }: { places: KakaoPlace[]; selectedId: string | null; onSelect(id: string): void }) {
  return <div className="demo-focus-map" aria-label="목데이터 데모 지도">
    <div className="demo-road horizontal one"/><div className="demo-road horizontal two"/><div className="demo-road vertical one"/><div className="demo-road vertical two"/>
    <span className="current-location-pin" title="현재 위치"><i/>내 위치</span>
    {places.map((place, index) => <button
      className={`demo-place-pin ${selectedId === place.id ? "selected" : ""}`}
      style={{ left: `${18 + (index % 3) * 30}%`, top: `${22 + (index % 2) * 40}%` }}
      type="button"
      onClick={() => onSelect(place.id)}
      aria-label={`${place.placeName} 지도에서 선택`}
      key={place.id}
    ><span>{index + 1}</span><small>{place.placeName}</small></button>)}
    <span className="map-mode-ribbon">KAKAO PLACE · MOCK MAP</span>
  </div>;
}

function LiveKakaoMap({ places, selectedId, center, onSelect }: { places: KakaoPlace[]; selectedId: string | null; center: Coordinates; onSelect(id: string): void }) {
  const mapElement = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<KakaoMapsApi | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unconfigured" | "error">("loading");

  useEffect(() => {
    let active = true;
    fetch("/api/kakao/config", { cache: "no-store" })
      .then(async (response) => response.json() as Promise<{ configured: boolean; javascriptKey?: string }>)
      .then(async (config) => {
        if (!config.configured || !config.javascriptKey) {
          if (active) setStatus("unconfigured");
          return;
        }
        const maps = await loadKakaoMaps(config.javascriptKey);
        if (active) { setApi(maps); setStatus("ready"); }
      })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!api || !mapElement.current || places.length === 0) return;
    mapElement.current.replaceChildren();
    const selected = places.find((place) => place.id === selectedId) ?? places[0];
    const selectedPosition = new api.LatLng(selected.latitude, selected.longitude);
    const map = new api.Map(mapElement.current, { center: selectedPosition, level: 4 });
    const markers: KakaoMarkerInstance[] = [];
    const bounds = new api.LatLngBounds();

    const currentPosition = new api.LatLng(center.latitude, center.longitude);
    bounds.extend(currentPosition);
    markers.push(new api.Marker({ map, position: currentPosition, title: "현재 위치" }));

    for (const place of places) {
      const position = new api.LatLng(place.latitude, place.longitude);
      bounds.extend(position);
      const marker = new api.Marker({ map, position, title: place.placeName, clickable: true });
      api.event.addListener(marker, "click", () => onSelect(place.id));
      markers.push(marker);
    }

    const label = document.createElement("div");
    label.className = "kakao-active-label";
    label.textContent = selected.placeName;
    const overlay = new api.CustomOverlay({ map, position: selectedPosition, content: label, xAnchor: .5, yAnchor: 1.65, zIndex: 5 });
    map.panTo(selectedPosition);
    window.setTimeout(() => map.relayout(), 0);
    return () => { markers.forEach((marker) => marker.setMap(null)); overlay.setMap(null); };
  }, [api, center.latitude, center.longitude, onSelect, places, selectedId]);

  if (status === "unconfigured") return <div className="map-unavailable"><span>🗺️</span><strong>실제 카카오 지도를 표시하려면 JavaScript 키가 필요해요.</strong><p>식당 목록의 ‘카카오맵에서 보기’는 계속 사용할 수 있습니다.</p></div>;
  if (status === "error") return <div className="map-unavailable error"><span>!</span><strong>카카오 지도를 불러오지 못했어요.</strong><p>등록 도메인과 JavaScript 키를 확인해 주세요.</p></div>;
  return <div className="live-kakao-map" ref={mapElement} aria-label="카카오 주변 식당 지도">{status === "loading" && <div className="map-loading">카카오 지도를 준비하고 있어요…</div>}</div>;
}

function RestaurantMap({ mode, recommendations, selectedId, center, onSelect }: { mode: DemoMode; recommendations: RestaurantRecommendation[]; selectedId: string | null; center: Coordinates; onSelect(id: string): void }) {
  const places = recommendations.map((recommendation) => recommendation.place);
  return mode === "fixture"
    ? <DemoFocusMap places={places} selectedId={selectedId} onSelect={onSelect}/>
    : <LiveKakaoMap places={places} selectedId={selectedId} center={center} onSelect={onSelect}/>;
}

export function NearbyRestaurantExplorer({ profile, demoMode, onModeChange, onEditAllergies }: { profile: Profile; demoMode: DemoMode; onModeChange(mode: DemoMode): void; onEditAllergies(): void }) {
  const [query, setQuery] = useState("우유랑 땅콩 알레르기 있는데 파스타 먹고 싶어");
  const [coordinates, setCoordinates] = useState<Coordinates>(DEFAULT_COORDINATES);
  const [locationLabel, setLocationLabel] = useState("강남역 데모 위치");
  const [response, setResponse] = useState<RestaurantRecommendationResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  async function search(options?: { mode?: DemoMode; coordinates?: Coordinates; query?: string }) {
    const activeMode = options?.mode ?? demoMode;
    const activeCoordinates = options?.coordinates ?? coordinates;
    const activeQuery = options?.query ?? query;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        mode: activeMode,
        query: activeQuery,
        lat: String(activeCoordinates.latitude),
        lng: String(activeCoordinates.longitude),
        allergies: profile.allergies.join(","),
        foodAllergens: (profile.foodAllergens ?? []).join(","),
      });
      const apiResponse = await fetch(`/api/restaurants/recommend?${params.toString()}`, { cache: "no-store" });
      const data = (await apiResponse.json()) as RestaurantRecommendationResponse & { error?: string };
      if (!apiResponse.ok) throw new Error(data.error ?? "주변 식당을 불러오지 못했습니다.");
      setResponse(data);
      setSelectedId(data.recommendations[0]?.place.id ?? null);
    } catch (reason) {
      setResponse(null);
      setSelectedId(null);
      setError(reason instanceof Error ? reason.message : "주변 식당을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void search(); }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void search();
  }

  function switchMode(mode: DemoMode) {
    onModeChange(mode);
    void search({ mode });
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("이 브라우저는 현재 위치를 지원하지 않습니다.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setCoordinates(next);
      setLocationLabel("내 현재 위치");
      setLocating(false);
      void search({ coordinates: next });
    }, () => {
      setLocating(false);
      setError("위치 권한을 확인하지 못해 강남역 데모 위치를 유지합니다.");
    }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
  }

  const selected = response?.recommendations.find((recommendation) => recommendation.place.id === selectedId) ?? null;
  const allergyLabels = useMemo(() => [...new Set([
    ...(response?.intent.allergies ?? profile.allergies).map((allergen) => allergyName(allergen)),
    ...(response?.intent.foodAllergens ?? profile.foodAllergens ?? []).map((sourceId) => FOOD_ALLERGEN_BY_ID.get(sourceId)?.labelKo ?? sourceId),
  ])], [profile.allergies, profile.foodAllergens, response]);

  return <section className="nearby-layout">
    <header className="nearby-hero">
      <div><span className="eyebrow">NEARBY FOOD MATCH</span><h1>지금 근처에서<br/><em>먹을 후보 찾기</em></h1></div>
      <button className="location-button" type="button" onClick={useCurrentLocation} disabled={locating}><span>⌖</span><small>현재 위치</small><strong>{locating ? "확인 중…" : locationLabel}</strong></button>
    </header>

    <div className="recommendation-pipeline" aria-label="추천 데이터 흐름">
      <span><i>⌖</i>현재 위치</span><b>+</b><span><i>♡</i>내 알레르기</span><b>+</b><span><i>K</i>카카오 식당</span><b>+</b><span><i>DB</i>실제 메뉴</span><b>→</b><strong>추천</strong>
    </div>

    <div className="nearby-control-card">
      <div className="nearby-mode-switch" role="group" aria-label="주변 식당 데이터 모드">
        <button className={demoMode === "fixture" ? "selected" : ""} type="button" onClick={() => switchMode("fixture")}>🧪 목데이터</button>
        <button className={demoMode === "live" ? "selected live" : ""} type="button" onClick={() => switchMode("live")}>📡 카카오 실연동</button>
      </div>
      <form className="restaurant-search" onSubmit={submit}>
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="먹고 싶은 음식과 알레르기 검색" placeholder="예: 우유 알레르기 있는데 파스타 먹고 싶어"/>
        <button type="submit" disabled={loading}>{loading ? "검색 중" : "검색"}</button>
      </form>
      <div className="active-allergy-row">
        <div><small>적용 중인 알레르기</small>{allergyLabels.length ? allergyLabels.map((label) => <span key={label}>{label}</span>) : <span className="empty">선택 없음</span>}</div>
        <button type="button" onClick={onEditAllergies}>내 조건 수정</button>
      </div>
      {response?.intent.inferredAllergies.length ? <p className="intent-note">문장에서 {response.intent.inferredAllergies.map((allergen) => allergyName(allergen)).join("·")} 알레르기를 감지해 이번 검색에만 추가했어요. 검색 음식: <strong>{response.intent.keyword}</strong></p> : null}
    </div>

    {error && <div className="nearby-error" role="alert"><span>!</span><div><strong>추천을 만들지 못했어요.</strong><p>{error}</p></div></div>}

    {response && <>
      <div className="recommendation-heading"><div><span className={`source-signal ${response.source.mode}`}>{response.source.mode === "live" ? "LIVE" : "MOCK"}</span><h2>{response.intent.keyword} 식당 {response.recommendations.length}개</h2></div><small>거리 + 메뉴 DB 연결률 순</small></div>
      <div className="restaurant-recommendation-list">
        {response.recommendations.map((recommendation, index) => {
          const active = selectedId === recommendation.place.id;
          return <button className={`restaurant-recommendation ${active ? "selected" : ""} ${recommendation.recommendation}`} type="button" onClick={() => setSelectedId(recommendation.place.id)} key={recommendation.place.id}>
            <span className="restaurant-rank">{index + 1}</span>
            <span className="restaurant-copy"><strong>{recommendation.place.placeName}<small>{distanceLabel(recommendation.place.distanceMeters)}</small></strong><i className={recommendation.linkStatus}>{recommendation.linkStatus === "kakao-place-id" ? "ID 연결 완료" : "메뉴 미연결"}</i>
              {recommendation.linkStatus === "kakao-place-id" ? <span className="restaurant-counts"><b>확인 가능한 메뉴 {recommendation.checkableMenuCount}개</b><em>{allergyLabels.join("·") || "선택 조건"} 관련 {recommendation.excludedMenuCount}개 제외</em><strong>선택 후보 {recommendation.candidateMenuCount}개</strong>{recommendation.unknownMenuCount > 0 && <small>정보 부족 {recommendation.unknownMenuCount}개</small>}</span> : <span className="unlinked-copy">카카오에는 있지만 우리 DB에 실제 메뉴가 없어 추천하지 않아요.</span>}
            </span>
            <span className="focus-arrow">지도 보기 ›</span>
          </button>;
        })}
      </div>

      <div className="nearby-map-card">
        <div className="map-card-heading"><div><span>🗺️</span><div><strong>카카오맵 위치</strong><small>식당을 누르면 마커와 상세가 함께 바뀌어요.</small></div></div>{selected && <span>{distanceLabel(selected.place.distanceMeters)}</span>}</div>
        <RestaurantMap mode={demoMode} recommendations={response.recommendations} selectedId={selectedId} center={response.center} onSelect={setSelectedId}/>
      </div>

      {selected && <article className="restaurant-bottom-sheet">
        <div className="sheet-handle"/>
        <header><div><span className={`coverage-badge ${selected.linkStatus}`}>{selected.linkStatus === "kakao-place-id" ? "우리 DB 연결" : "정보 부족"}</span><h2>{selected.place.placeName}</h2><p>{selected.place.roadAddressName || selected.place.addressName}</p>{selected.place.phone && <a href={`tel:${selected.place.phone}`}>{selected.place.phone}</a>}</div><strong>{distanceLabel(selected.place.distanceMeters)}</strong></header>
        {selected.linkStatus === "kakao-place-id" ? <>
          <div className="menu-verification-line"><span>✓</span><p><strong>{selected.menuSource}</strong>{selected.menuVerifiedAt && `${new Date(selected.menuVerifiedAt).toLocaleDateString("ko-KR")} 기준 · 카카오 식당 ID 정확히 일치`}</p></div>
          <div className="nearby-menu-list">{selected.menus.map((menu) => <div className={`nearby-menu-row ${menu.verdict}`} key={menu.id}><span className="menu-verdict-icon">{menu.verdict === "candidate" ? "✓" : menu.verdict === "avoid" ? "!" : "?"}</span><span><strong>{menu.name}<small>{menu.nameEn}</small></strong><em>{menu.verdict === "candidate" ? "조건상 선택 후보" : menu.verdict === "avoid" ? `${[...menu.matchedAllergens.map((allergen) => allergyName(allergen)), ...menu.matchedFoodAllergens.map((id) => FOOD_ALLERGEN_BY_ID.get(id)?.labelKo ?? id)].join("·")} 포함` : "선택한 세부 식품 정보 부족"}</em></span><b>{priceLabel(menu.price)}</b></div>)}</div>
        </> : <div className="no-menu-database"><span>?</span><div><strong>실제 메뉴·알레르겐 연결이 아직 없어요.</strong><p>카카오 장소 정보만으로는 먹을 수 있는 메뉴 수를 계산하지 않습니다.</p></div></div>}
        <div className="restaurant-sheet-actions"><a href={selected.place.placeUrl} target="_blank" rel="noreferrer">카카오맵에서 보기 ↗</a>{selected.linkStatus === "kakao-place-id" && <span>후보도 주문 전 교차오염을 확인하세요.</span>}</div>
      </article>}
    </>}
  </section>;
}
