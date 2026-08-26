"use client";

import { useCallback, useRef, useState } from "react";
import { ApiFailure } from "@/lib/api-error";
import type { TranslationKey } from "@/lib/i18n";
import type { ScanObservation, ScanPlaceReference } from "@/lib/types";

export interface ScanPlacePrompt {
  observationId: string;
  candidate: ScanPlaceReference;
}

export interface ScanPlaceLinkOptions {
  locationSharingAllowed: boolean;
  t(key: TranslationKey): string;
  failureNotice(error: unknown, fallbackKey: TranslationKey): string;
  onNotice(message: string): void;
}

export interface ScanPlaceLink {
  prompt: ScanPlacePrompt | null;
  confirmedPlace: ScanPlaceReference | null;
  saving: boolean;
  resolve(action: "confirm" | "dismiss"): Promise<void>;
  /** 새 촬영을 시작할 때 이전 후보를 화면과 서버 양쪽에서 정리한다. */
  startScan(): void;
  /** 방금 저장된 촬영을 현재 촬영으로 삼고 주변 후보를 한 번만 제안한다. */
  trackObservation(observationId: string): void;
  reset(): void;
}

function currentCoordinates(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("GEOLOCATION_UNAVAILABLE"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => reject(new Error("GEOLOCATION_DENIED")),
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 120000 },
    );
  });
}

function dismissOnServer(observationId: string): void {
  void fetch(`/api/scan-observations/${encodeURIComponent(observationId)}/place`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "dismiss" }),
  });
}

/**
 * 촬영한 메뉴판을 실제 카카오 장소와 연결할지 묻는 흐름을 담당한다.
 *
 * 후보 제안은 촬영 하나당 한 번만 하고, 사용자가 확인하기 전에는 어떤 장소도
 * 이 촬영의 매장으로 삼지 않는다.
 */
export function useScanPlaceLink(options: ScanPlaceLinkOptions): ScanPlaceLink {
  const [prompt, setPrompt] = useState<ScanPlacePrompt | null>(null);
  const [confirmedPlace, setConfirmedPlace] = useState<ScanPlaceReference | null>(null);
  const [saving, setSaving] = useState(false);
  const attempted = useRef(new Set<string>());
  const activeObservation = useRef<string | null>(null);
  const savingRef = useRef(false);
  const promptRef = useRef<ScanPlacePrompt | null>(null);
  // 콜백을 다시 만들지 않고도 최신 번역기와 동의 상태를 읽는다.
  const latest = useRef(options);
  latest.current = options;

  promptRef.current = prompt;

  const offerOnce = useCallback(async (observationId: string) => {
    if (!latest.current.locationSharingAllowed || attempted.current.has(observationId)) return;
    attempted.current.add(observationId);
    try {
      const coordinates = await currentCoordinates();
      if (activeObservation.current !== observationId) return;
      const response = await fetch(`/api/scan-observations/${encodeURIComponent(observationId)}/place-candidate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...coordinates, mode: "live" }),
      });
      const data = (await response.json()) as { candidate?: ScanPlaceReference | null };
      if (response.ok && data.candidate && activeObservation.current === observationId) {
        setPrompt({ observationId, candidate: data.candidate });
      }
    } catch {
      // 위치 권한 거부·주변 후보 없음·카카오 장애는 메뉴 분석을 막거나 추가 알림을 만들지 않는다.
    }
  }, []);

  const trackObservation = useCallback((observationId: string) => {
    activeObservation.current = observationId;
    void offerOnce(observationId);
  }, [offerOnce]);

  const startScan = useCallback(() => {
    activeObservation.current = null;
    const previous = promptRef.current;
    if (previous) {
      setPrompt(null);
      dismissOnServer(previous.observationId);
    }
    setConfirmedPlace(null);
  }, []);

  const resolve = useCallback(async (action: "confirm" | "dismiss") => {
    const current = promptRef.current;
    if (!current || savingRef.current) return;
    if (action === "dismiss") setPrompt(null);
    savingRef.current = true;
    setSaving(true);
    const { t, failureNotice, onNotice } = latest.current;
    try {
      const response = await fetch(`/api/scan-observations/${encodeURIComponent(current.observationId)}/place`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as { observation?: ScanObservation; error?: string };
      if (!response.ok || !data.observation) throw new ApiFailure(data.error);
      if (action === "confirm" && activeObservation.current === current.observationId) {
        setConfirmedPlace(data.observation.confirmedPlace ?? current.candidate);
        setPrompt(null);
        onNotice(t("scan.place.linked"));
      } else {
        onNotice(t("scan.place.unlinked"));
      }
    } catch (error) {
      if (action === "confirm") onNotice(failureNotice(error, "scan.place.saveFailed"));
      // 건너뛰기는 저장 실패 여부와 관계없이 이 스캔에서 다시 묻지 않는다.
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

  const reset = useCallback(() => {
    activeObservation.current = null;
    setPrompt(null);
    setConfirmedPlace(null);
  }, []);

  return { prompt, confirmedPlace, saving, resolve, startScan, trackObservation, reset };
}
