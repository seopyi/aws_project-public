"use client";

import { useCallback, useEffect, useState } from "react";
import type { ScanPlaceLink } from "@/components/hooks/useScanPlaceLink";
import { ApiFailure } from "@/lib/api-error";
import { MENU_ANALYSIS_STORAGE_KEY, readStoredMenuAnalysis, serializeStoredMenuAnalysis } from "@/lib/menu-analysis-storage";
import type { TranslationKey, TranslationParams } from "@/lib/i18n";
import type { JudgedMenu, MenuItem, Profile } from "@/lib/types";

interface CustomerMenuAnalysisOptions {
  profile: Profile;
  savedProfileReady: boolean;
  scanPlace: Pick<ScanPlaceLink, "startScan" | "trackObservation">;
  t(key: TranslationKey, params?: TranslationParams): string;
  failureNotice(error: unknown, fallbackKey: TranslationKey): string;
  onNotice(message: string): void;
  onStep(step: "home" | "profile" | "results"): void;
  onBeforeScan(): void;
}

export function useCustomerMenuAnalysis(options: CustomerMenuAnalysisOptions) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [judged, setJudged] = useState<JudgedMenu[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    try {
      const stored = readStoredMenuAnalysis(window.localStorage.getItem(MENU_ANALYSIS_STORAGE_KEY));
      if (stored.status === "restored") {
        setMenus(stored.menus);
        setJudged(stored.judged);
      } else if (stored.status === "invalid") {
        window.localStorage.removeItem(MENU_ANALYSIS_STORAGE_KEY);
      }
    } catch {
      // 저장소를 사용할 수 없어도 현재 세션 분석은 계속 제공한다.
    }
  }, []);

  const persist = useCallback((nextMenus: MenuItem[], nextJudged: JudgedMenu[]) => {
    try {
      window.localStorage.setItem(MENU_ANALYSIS_STORAGE_KEY, serializeStoredMenuAnalysis(nextMenus, nextJudged));
    } catch {
      // 기기 저장이 막혀도 현재 세션 결과는 유지한다.
    }
  }, []);

  const applyJudgement = useCallback(async (nextMenus = menus, nextProfile = options.profile) => {
    const response = await fetch("/api/judge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ menus: nextMenus, profile: nextProfile }),
    });
    if (!response.ok) throw new ApiFailure(((await response.json().catch(() => ({}))) as { error?: string }).error);
    const data = (await response.json()) as { menus: JudgedMenu[] };
    setJudged(data.menus);
    persist(nextMenus, data.menus);
  }, [menus, options.profile, persist]);

  const selectPhoto = useCallback((next: File | null) => {
    setFile(next);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return next ? URL.createObjectURL(next) : null;
    });
  }, []);

  const scan = useCallback(async (): Promise<"photo-required" | "completed"> => {
    if (!file) {
      options.onNotice(options.t("scan.error.photoRequired"));
      return "photo-required";
    }
    const previousAnalysis = { menus, judged };
    setLoading(true);
    options.onNotice("");
    setMenus([]);
    setJudged([]);
    options.onBeforeScan();
    try {
      window.localStorage.removeItem(MENU_ANALYSIS_STORAGE_KEY);
    } catch {
      // 저장소를 사용할 수 없어도 새 분석은 진행한다.
    }
    options.scanPlace.startScan();
    try {
      const body = new FormData();
      body.append("image", file);
      body.append("language", options.profile.language);
      const response = await fetch("/api/scan", { method: "POST", body });
      const data = (await response.json()) as { menus?: MenuItem[]; observationId?: string; error?: string };
      if (!response.ok || !data.menus) throw new ApiFailure(data.error);
      setMenus(data.menus);
      if (data.observationId) options.scanPlace.trackObservation(data.observationId);
      if (options.savedProfileReady) {
        await applyJudgement(data.menus, options.profile);
        options.onStep("results");
        options.onNotice(options.t("scan.notice.savedResult", { count: data.menus.length }));
      } else {
        options.onStep("profile");
        options.onNotice(options.t("scan.notice.liveReady", { count: data.menus.length }));
      }
    } catch (error) {
      setMenus(previousAnalysis.menus);
      setJudged(previousAnalysis.judged);
      if (previousAnalysis.menus.length > 0 || previousAnalysis.judged.length > 0) {
        persist(previousAnalysis.menus, previousAnalysis.judged);
      }
      options.onNotice(options.failureNotice(error, "scan.error.analysis"));
    } finally {
      setLoading(false);
    }
    return "completed";
  }, [applyJudgement, file, judged, menus, options, persist]);

  const showResults = useCallback(async () => {
    setLoading(true);
    try {
      await applyJudgement(menus, options.profile);
      options.onStep("results");
      options.onNotice("");
    } finally {
      setLoading(false);
    }
  }, [applyJudgement, menus, options]);

  const reset = useCallback(() => {
    setMenus([]);
    setJudged([]);
    setFile(null);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
  }, []);

  return { file, preview, menus, judged, loading, selectPhoto, scan, showResults, reset };
}
