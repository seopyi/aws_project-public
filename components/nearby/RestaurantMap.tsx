"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { RISK_LEVEL_META } from "@/lib/cuisine-risk";
import type { KakaoPlace, RestaurantRecommendation } from "@/lib/restaurant-types";
import { riskLabelKeys, type Coordinates, type RiskMap } from "@/components/nearby/restaurant-risk";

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
};

declare global {
  interface Window { kakao?: { maps: KakaoMapsApi } }
}

let kakaoScriptPromise: Promise<KakaoMapsApi> | undefined;

function loadKakaoMaps(javascriptKey: string, errorMessage: string): Promise<KakaoMapsApi> {
  if (window.kakao?.maps) return new Promise((resolve) => window.kakao!.maps.load(() => resolve(window.kakao!.maps)));
  if (kakaoScriptPromise) return kakaoScriptPromise;
  kakaoScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(javascriptKey)}&autoload=false`;
    script.async = true;
    script.onload = () => {
      if (!window.kakao?.maps) { reject(new Error(errorMessage)); return; }
      window.kakao.maps.load(() => resolve(window.kakao!.maps));
    };
    script.onerror = () => reject(new Error(errorMessage));
    document.head.appendChild(script);
  });
  kakaoScriptPromise.catch(() => { kakaoScriptPromise = undefined; });
  return kakaoScriptPromise;
}

function LiveKakaoMap({ places, risks, selectedId, center, onSelect }: {
  places: KakaoPlace[];
  risks: RiskMap;
  selectedId: string | null;
  center: Coordinates;
  onSelect(id: string): void;
}) {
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
  }, [t]);

  const mapInstance = useRef<KakaoMapInstance | null>(null);
  const pins = useRef(new Map<string, { pin: HTMLButtonElement; overlay: KakaoOverlayInstance; position: KakaoPosition }>());
  const centeredId = useRef<string | null>(null);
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
  }, [api, center.latitude, center.longitude, places, risks, t]);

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

export function RestaurantMap({ recommendations, risks, selectedId, center, onSelect }: {
  recommendations: RestaurantRecommendation[];
  risks: RiskMap;
  selectedId: string | null;
  center: Coordinates;
  onSelect(id: string): void;
}) {
  const places = useMemo(() => recommendations.map((recommendation) => recommendation.place), [recommendations]);
  return <LiveKakaoMap places={places} risks={risks} selectedId={selectedId} center={center} onSelect={onSelect}/>;
}
