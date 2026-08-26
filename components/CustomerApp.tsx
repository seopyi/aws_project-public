"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { AllergenEvidencePanel } from "@/components/AllergenEvidencePanel";
import { NearbyRestaurantExplorer } from "@/components/NearbyRestaurantExplorer";
import { FoodAllergenPicker } from "@/components/FoodAllergenPicker";
import { MenuCultureGuide } from "@/components/MenuCultureGuide";
import { ProfileQuickEditor } from "@/components/ProfileQuickEditor";
import { SafetyConsentGate, type OnboardingPreferences } from "@/components/SafetyConsentGate";
import { REPORTER_TOKEN_KEY, StaffCommunicationCard } from "@/components/StaffCommunicationCard";
import { I18nProvider } from "@/components/I18nProvider";
import { CustomerBottomNav, type CustomerScreen as AppStep } from "@/components/CustomerBottomNav";
import { EatSafeIcon } from "@/components/ui/EatSafeIcons";
import { FoodPixelSprite } from "@/components/ui/FoodPixelSprite";
import { AllergenChip, Button, Card, StatusBadge, StepIndicator, type SafetyStatus } from "@/components/ui/EatSafePrimitives";
import { browserLocale, detectPreferredLanguage } from "@/lib/app-language";
import { CONSENT_STORAGE_KEY, readConsent, readConsentPreferences, serializeConsent, type ConsentPreferences, type ConsentState } from "@/lib/consent-storage";
import { formatCurrency, formatDate, formatDateTime, translate, type TranslationKey, type TranslationParams } from "@/lib/i18n";
import { MENU_ANALYSIS_STORAGE_KEY, readStoredMenuAnalysis, serializeStoredMenuAnalysis } from "@/lib/menu-analysis-storage";
import { DEFAULT_TRIP_DAYS, LEGACY_PROFILE_STORAGE_KEY, PROFILE_SESSION_STORAGE_KEY, PROFILE_STORAGE_KEY, TRIP_DAY_OPTIONS, normalizeTripDays, readStoredProfile, serializeStoredProfile } from "@/lib/profile-storage";
import { summarizeProfileConditions } from "@/lib/profile-condition-summary";
import { compactMenuReason } from "@/lib/menu-verdict-display";
import type { Diet, JudgedMenu, MenuItem, Profile, Question, ScanObservation, ScanPlaceReference, Verdict } from "@/lib/types";

const dietOptions: { id: Diet; labelKey: TranslationKey; icon: string }[] = [
  { id: "vegetarian", labelKey: "profile.diet.vegetarian", icon: "🥬" },
  { id: "vegan", labelKey: "profile.diet.vegan", icon: "🌱" },
  { id: "no-pork", labelKey: "profile.diet.noPork", icon: "🚫" },
  { id: "no-beef", labelKey: "profile.diet.noBeef", icon: "🚫" },
];

const verdictMeta: Record<Verdict, { labelKey: TranslationKey; icon: string; helperKey: TranslationKey }> = {
  safe: { labelKey: "results.safe.label", icon: "✓", helperKey: "results.safe.helper" },
  ask: { labelKey: "results.ask.label", icon: "△", helperKey: "results.ask.helper" },
  avoid: { labelKey: "results.avoid.label", icon: "!", helperKey: "results.avoid.helper" },
};

const verdictStatus: Record<Verdict, SafetyStatus> = {
  safe: "safe",
  ask: "caution",
  avoid: "danger",
};

const initialProfile: Profile = { language: "ko", allergies: [], foodAllergens: [], diets: [], accessibilityMode: false, tripDays: DEFAULT_TRIP_DAYS };

type ProfileMemoryState = "loading" | "idle" | "restored" | "saved" | "expired" | "cleared" | "unavailable";
type ScanPlacePrompt = { observationId: string; candidate: ScanPlaceReference };

function toggleValue<T extends string>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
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

export default function CustomerApp() {
  const [step, setStep] = useState<AppStep>("home");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [judged, setJudged] = useState<JudgedMenu[]>([]);
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [filter, setFilter] = useState<Verdict | "all">("all");
  const [selected, setSelected] = useState<JudgedMenu | null>(null);
  const [staffMenu, setStaffMenu] = useState<JudgedMenu | null>(null);
  const [pending, setPending] = useState<Question | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [rememberProfile, setRememberProfile] = useState(false);
  const [profileMemoryState, setProfileMemoryState] = useState<ProfileMemoryState>("loading");
  const [profileExpiresAt, setProfileExpiresAt] = useState<number | null>(null);
  const [consent, setConsent] = useState<ConsentState | "checking">("checking");
  const [reviewingConsent, setReviewingConsent] = useState(false);
  const [locationSharingAllowed, setLocationSharingAllowed] = useState(false);
  const [scanPlacePrompt, setScanPlacePrompt] = useState<ScanPlacePrompt | null>(null);
  const [confirmedScanPlace, setConfirmedScanPlace] = useState<ScanPlaceReference | null>(null);
  const [placeLinkLoading, setPlaceLinkLoading] = useState(false);
  const [quickProfileOpen, setQuickProfileOpen] = useState(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(false);
  const [nearbyProfileRevision, setNearbyProfileRevision] = useState(0);
  const profileStorageReady = useRef(false);
  const lastStoredProfile = useRef(`session:${JSON.stringify(initialProfile)}`);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const attemptedPlaceObservations = useRef(new Set<string>());
  const activeScanObservation = useRef<string | null>(null);
  const activeDataMode = "live" as const;
  const t = useMemo(() => (key: TranslationKey, params?: TranslationParams) => translate(profile.language, key, params), [profile.language]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    try {
      const detectedLanguage = detectPreferredLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
      setProfile((current) => ({ ...current, language: detectedLanguage }));
      const rawConsent = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      setConsent(readConsent(rawConsent));
      setLocationSharingAllowed(readConsentPreferences(rawConsent).locationSharing);
    } catch {
      // 저장소를 못 쓰면 기록은 남기지 못하지만 고지는 그대로 보여준다.
      setConsent("pending");
    }
  }, []);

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
      // 저장소를 사용할 수 없어도 현재 세션의 분석은 계속 제공한다.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = browserLocale(profile.language);
  }, [profile.language]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step]);

  function agreeToSafetyNotice(preferences: ConsentPreferences, onboarding: OnboardingPreferences) {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, serializeConsent(preferences));
    } catch {
      // 기록 실패는 이용을 막지 않는다. 다음 방문에 다시 고지된다.
    }
    setProfile((current) => ({ ...current, tripDays: onboarding.tripDays }));
    setRememberProfile(onboarding.rememberProfile);
    setLocationSharingAllowed(preferences.locationSharing);
    setConsent("agreed");
    setReviewingConsent(false);
  }

  function allowLocationSharing() {
    const preferences = { locationSharing: true };
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, serializeConsent(preferences));
    } catch {
      // 브라우저 저장이 막혀도 이번 세션의 명시적 선택은 적용한다.
    }
    setLocationSharingAllowed(true);
  }

  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
      const tripStored = readStoredProfile(window.localStorage.getItem(PROFILE_STORAGE_KEY));
      const sessionStored = readStoredProfile(window.sessionStorage.getItem(PROFILE_SESSION_STORAGE_KEY));
      if (tripStored.status === "expired" || tripStored.status === "invalid") window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      if (sessionStored.status === "expired" || sessionStored.status === "invalid") window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      const stored = tripStored.status === "restored" ? tripStored : sessionStored;
      if (stored.status === "restored") {
        const rememberedForTrip = tripStored.status === "restored";
        if (rememberedForTrip) window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
        setProfile(stored.profile);
        setRememberProfile(rememberedForTrip);
        setProfileExpiresAt(rememberedForTrip ? stored.expiresAt : null);
        setProfileMemoryState("restored");
        lastStoredProfile.current = `${rememberedForTrip ? "trip" : "session"}:${JSON.stringify(stored.profile)}`;
      } else {
        setProfileMemoryState(tripStored.status === "expired" || sessionStored.status === "expired" ? "expired" : "idle");
        lastStoredProfile.current = `session:${JSON.stringify(initialProfile)}`;
      }
    } catch {
      setProfileMemoryState("unavailable");
    } finally {
      profileStorageReady.current = true;
    }
  }, []);

  useEffect(() => {
    if (!profileStorageReady.current) return;
    const target = rememberProfile ? "trip" : "session";
    const nextProfile = `${target}:${JSON.stringify(profile)}`;
    if (nextProfile === lastStoredProfile.current) return;
    try {
      const stored = serializeStoredProfile(profile);
      if (rememberProfile) {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, stored.raw);
        window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(PROFILE_SESSION_STORAGE_KEY, stored.raw);
        window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      }
      lastStoredProfile.current = nextProfile;
      setProfileExpiresAt(rememberProfile ? stored.expiresAt : null);
      setProfileMemoryState("saved");
    } catch {
      setProfileMemoryState("unavailable");
    }
  }, [profile, rememberProfile]);

  function clearAllData() {
    if (!window.confirm(t("profile.deleteConfirm"))) return;
    try {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
      window.localStorage.removeItem(REPORTER_TOKEN_KEY);
      window.localStorage.removeItem(MENU_ANALYSIS_STORAGE_KEY);
      window.sessionStorage.removeItem(PROFILE_SESSION_STORAGE_KEY);
      lastStoredProfile.current = `session:${JSON.stringify(initialProfile)}`;
      const detectedLanguage = detectPreferredLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
      setProfile({ ...initialProfile, language: detectedLanguage });
      setRememberProfile(false);
      setProfileExpiresAt(null);
      setProfileMemoryState("cleared");
      setLocationSharingAllowed(false);
      setScanPlacePrompt(null);
      setConfirmedScanPlace(null);
      setMenus([]);
      setJudged([]);
      setSelected(null);
      setConsent("pending");
      setNotice(t("profile.deleteDone"));
    } catch {
      setProfileMemoryState("unavailable");
      setNotice(t("profile.deleteFailed"));
    }
  }

  async function applyJudgement(nextMenus = menus, nextProfile = profile) {
    const response = await fetch("/api/judge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ menus: nextMenus, profile: nextProfile }),
    });
    if (!response.ok) throw new Error(t("scan.error.analysis"));
    const data = (await response.json()) as { menus: JudgedMenu[] };
    setJudged(data.menus);
    try {
      window.localStorage.setItem(MENU_ANALYSIS_STORAGE_KEY, serializeStoredMenuAnalysis(nextMenus, data.menus));
    } catch {
      // 기기 저장이 막혀도 현재 세션의 분석 결과는 유지한다.
    }
  }

  useEffect(() => {
    if (!pending || pending.status !== "pending") return;
    const timer = window.setInterval(async () => {
      const response = await fetch(`/api/questions/${pending.id}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { question: Question };
      if (data.question.status === "answered") {
        setPending(data.question);
        const menuResponse = await fetch("/api/menu/seoul-table", { cache: "no-store" });
        const menuData = (await menuResponse.json()) as { menus: MenuItem[] };
        const matchingMenus = menuData.menus.filter((menu) => activeDataMode === "live" ? menu.id.startsWith("scan-") : !menu.id.startsWith("scan-"));
        setMenus(matchingMenus);
        await applyJudgement(matchingMenus, profile);
        setSelected(null);
        setNotice(t("results.pendingTitle"));
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [pending, profile, activeDataMode]);

  const tripDays = normalizeTripDays(profile.tripDays);
  const shownMenus = judged;

  const counts = useMemo(() => ({
    safe: shownMenus.filter((item) => item.verdict === "safe").length,
    ask: shownMenus.filter((item) => item.verdict === "ask").length,
    avoid: shownMenus.filter((item) => item.verdict === "avoid").length,
  }), [shownMenus]);
  const savedProfileReady = profileMemoryState === "restored" || profileMemoryState === "saved";
  const appliedConditions = useMemo(() => summarizeProfileConditions(profile), [profile]);

  function selectPhoto(next: File | null) {
    setFile(next);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    selectPhoto(event.currentTarget.files?.[0] ?? null);
    event.currentTarget.value = "";
  }

  function onCameraFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.currentTarget.files?.[0] ?? null;
    if (next) {
      selectPhoto(next);
      setNotice("");
      setStep("home");
    }
    event.currentTarget.value = "";
  }

  async function offerScanPlaceOnce(observationId: string) {
    if (!locationSharingAllowed || attemptedPlaceObservations.current.has(observationId)) return;
    attemptedPlaceObservations.current.add(observationId);
    try {
      const coordinates = await currentCoordinates();
      if (activeScanObservation.current !== observationId) return;
      const response = await fetch(`/api/scan-observations/${encodeURIComponent(observationId)}/place-candidate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...coordinates, mode: "live" }),
      });
      const data = (await response.json()) as { candidate?: ScanPlaceReference | null };
      if (response.ok && data.candidate && activeScanObservation.current === observationId) {
        setScanPlacePrompt({ observationId, candidate: data.candidate });
      }
    } catch {
      // 위치 권한 거부·주변 후보 없음·카카오 장애는 메뉴 분석을 막거나 추가 알림을 만들지 않는다.
    }
  }

  async function resolveScanPlace(action: "confirm" | "dismiss") {
    const prompt = scanPlacePrompt;
    if (!prompt || placeLinkLoading) return;
    if (action === "dismiss") setScanPlacePrompt(null);
    setPlaceLinkLoading(true);
    try {
      const response = await fetch(`/api/scan-observations/${encodeURIComponent(prompt.observationId)}/place`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as { observation?: ScanObservation; error?: string };
      if (!response.ok || !data.observation) throw new Error(data.error ?? t("scan.place.saveFailed"));
      if (action === "confirm" && activeScanObservation.current === prompt.observationId) {
        setConfirmedScanPlace(data.observation.confirmedPlace ?? prompt.candidate);
        setScanPlacePrompt(null);
        setNotice(t("scan.place.linked"));
      } else {
        setNotice(t("scan.place.unlinked"));
      }
    } catch (error) {
      if (action === "confirm") setNotice(error instanceof Error ? error.message : t("scan.place.saveFailed"));
      // 건너뛰기는 저장 실패 여부와 관계없이 이 스캔에서 다시 묻지 않는다.
    } finally {
      setPlaceLinkLoading(false);
    }
  }

  async function scan() {
    if (!file) {
      setNotice(t("scan.error.photoRequired"));
      fileInput.current?.click();
      return;
    }
    const previousAnalysis = { menus, judged };
    setLoading(true);
    setNotice("");
    setMenus([]);
    setJudged([]);
    setSelected(null);
    setStaffMenu(null);
    setFilter("all");
    try {
      window.localStorage.removeItem(MENU_ANALYSIS_STORAGE_KEY);
    } catch {
      // 저장소를 사용할 수 없어도 새 분석은 진행한다.
    }
    activeScanObservation.current = null;
    if (scanPlacePrompt) {
      const previous = scanPlacePrompt;
      setScanPlacePrompt(null);
      void fetch(`/api/scan-observations/${encodeURIComponent(previous.observationId)}/place`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss" }),
      });
    }
    setConfirmedScanPlace(null);
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch("/api/scan", { method: "POST", body });
      const data = (await response.json()) as { menus?: MenuItem[]; mode?: "live"; scanner?: string; observationId?: string; knowledgeStats?: { reused: number; created: number; officialLocalizations: number }; error?: string };
      if (!response.ok || !data.menus) throw new Error(data.error ?? t("scan.error.analysis"));
      setMenus(data.menus);
      if (data.observationId) {
        activeScanObservation.current = data.observationId;
        void offerScanPlaceOnce(data.observationId);
      }
      if (savedProfileReady) {
        await applyJudgement(data.menus, profile);
        setStep("results");
        setNotice(t("scan.notice.savedResult", { count: data.menus.length }));
      } else {
        setStep("profile");
        setNotice(t("scan.notice.liveReady"));
      }
    } catch (error) {
      setMenus(previousAnalysis.menus);
      setJudged(previousAnalysis.judged);
      if (previousAnalysis.menus.length > 0 || previousAnalysis.judged.length > 0) {
        try {
          window.localStorage.setItem(MENU_ANALYSIS_STORAGE_KEY, serializeStoredMenuAnalysis(previousAnalysis.menus, previousAnalysis.judged));
        } catch {
          // 저장소를 사용할 수 없어도 복구한 현재 세션 결과는 유지한다.
        }
      }
      setNotice(error instanceof Error ? error.message : t("scan.error.analysis"));
    } finally {
      setLoading(false);
    }
  }

  async function showResults() {
    setLoading(true);
    try {
      await applyJudgement(menus, profile);
      setStep("results");
      setNotice("");
    } finally {
      setLoading(false);
    }
  }

  async function askRestaurant(menu: JudgedMenu) {
    setLoading(true);
    try {
      const response = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ menuId: menu.id }),
      });
      const data = (await response.json()) as { question?: Question; error?: string };
      if (!response.ok || !data.question) throw new Error(data.error ?? t("staff.saveFailed"));
      setPending(data.question);
      setSelected(null);
      setNotice(t("results.pendingTitle"));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("staff.saveFailed"));
    } finally {
      setLoading(false);
    }
  }

  async function speakMenuList() {
    const text = `${t("results.found", { count: shownMenus.length })}. ` + shownMenus.map((item, index) => `${index + 1}. ${item.name}, ${formatCurrency(profile.language, item.price)}. ${t(verdictMeta[item.verdict].labelKey)}.`).join(" ");
    if (profile.language === "ko" || profile.language === "en") {
      try {
        const response = await fetch(`/api/speech?language=${profile.language}&text=${encodeURIComponent(text)}`);
        if (response.headers.get("content-type")?.includes("audio")) {
          const audio = new Audio(URL.createObjectURL(await response.blob()));
          await audio.play();
          return;
        }
          } catch { /* Fall back to browser speech. */ }
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = browserLocale(profile.language);
    window.speechSynthesis.speak(utterance);
  }

  const visibleMenus = filter === "all" ? shownMenus : shownMenus.filter((item) => item.verdict === filter);
  return (
    <I18nProvider language={profile.language}>
    <div
      className={profile.accessibilityMode ? "app-shell accessibility" : "app-shell"}
      data-theme="day"
      data-screen={step}
      data-language={profile.language}
    >
      <AppHeader language={profile.language} onLanguageChange={(language) => setProfile((current) => ({ ...current, language }))} />
      <main className={step === "nearby" ? "map-step" : undefined}>
        {notice && <div className="notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label={t("common.noticeClose")}>×</button></div>}
        {scanPlacePrompt && <section className="scan-place-confirmation" aria-label={t("scan.place.eyebrow")}>
          <span className="scan-place-pin" aria-hidden="true">⌖</span>
          <div className="scan-place-copy"><small>{t("scan.place.eyebrow")}</small><strong>{t("scan.place.question")}</strong><h2>{scanPlacePrompt.candidate.placeName}</h2><p>{scanPlacePrompt.candidate.categoryName}</p><p>{scanPlacePrompt.candidate.roadAddressName || scanPlacePrompt.candidate.addressName} · {t("scan.place.distance", { distance: scanPlacePrompt.candidate.distanceMeters })}</p><em>{t("scan.place.detail")}</em></div>
          <div className="scan-place-actions"><button className="confirm" type="button" onClick={() => void resolveScanPlace("confirm")} disabled={placeLinkLoading}>{t("scan.place.confirm")}</button><button type="button" onClick={() => void resolveScanPlace("dismiss")} disabled={placeLinkLoading}>{t("scan.place.dismiss")}</button></div>
        </section>}

        {step === "home" && (
          <section className="hero-grid home-screen">
            <header className="hero-copy home-intro">
              <div><div className="eyebrow">YOUR AI GUIDE TO EATING KOREA</div><h1 className="es-apptitle">{t("home.hero.line1")}<br /><em>{t("home.hero.line2")}</em></h1></div>
              <p>{t("home.hero.lead")}</p>
              <span className="home-pixel-mascot" aria-hidden="true">
                <img src="/pixel-tiger-guide.png" alt="" data-pixel />
              </span>
              <button className="home-pixel-callout" type="button" onClick={() => setStep(shownMenus.length > 0 ? "results" : "scan")}>{t("nav.scan")}</button>
            </header>

            <Card className="home-start-card">
              <StepIndicator steps={[
                { icon: <EatSafeIcon name="camera" size={20}/>, label: t("home.feature.scan.title"), tone: "primary" },
                { icon: <EatSafeIcon name="book" size={20}/>, label: t("home.feature.guide.title"), tone: "accent" },
                { icon: <EatSafeIcon name="shield" size={20}/>, label: t("home.feature.ask.title"), tone: "cool" },
              ]}/>
              <button className={`camera-view ${preview ? "has-preview" : ""} live`} type="button" onClick={() => fileInput.current?.click()} aria-label={t("scan.choosePhoto")}>
                {preview ? <img src={preview} alt={t("scan.previewAlt")} /> : <div className="dish-illustration pixel-menu-scene"><img src="/pixel-menu-scene.png" alt="" data-pixel /><span className="pixel-scene-copy"><EatSafeIcon name="camera" size={22}/><small>{t("scan.livePrompt").split("\n").map((line, index) => <span key={line}>{index > 0 && <br/>}{line}</span>)}</small></span></div>}
                <i className="corner tl"/><i className="corner tr"/><i className="corner bl"/><i className="corner br"/>
              </button>
              <input ref={fileInput} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} />
              <Button icon={<EatSafeIcon name="camera" size={22}/>} type="button" onClick={() => !preview ? fileInput.current?.click() : void scan()} disabled={loading}>{t(!preview ? "scan.choosePhoto" : "scan.start")}</Button>
              <p className="scan-hint">🔒 {t(preview ? savedProfileReady ? "scan.hint.liveSaved" : "scan.hint.liveNew" : "scan.hint.select")}</p>
            </Card>
          </section>
        )}

        {step === "scan" && (
          <section className="hero-grid menu-analysis-screen">
            <header className="analysis-intro">
              <div className="eyebrow">AI MENU ANALYSIS</div>
              <h1>{t("nav.scan")}</h1>
              <p>{t("home.hero.lead")}</p>
            </header>

            {shownMenus.length > 0 ? <section className="analysis-menu-preview"><h2 className="es-section-title">{t("results.found", { count: Math.min(shownMenus.length, 3) })}</h2><Card flush>{shownMenus.slice(0, 3).map((menu) => <button className="es-row" type="button" onClick={() => { setSelected(menu); setStep("results"); }} key={menu.id}><FoodPixelSprite food={menu} size="sm" className="es-row__thumb"/><span className="es-row__body"><span className="es-row__title">{menu.name}</span><span className="es-row__desc">{menu.description}</span></span><StatusBadge status={verdictStatus[menu.verdict]} label={t(verdictMeta[menu.verdict].labelKey)} /></button>)}</Card></section> : <Card className="analysis-empty-card"><EatSafeIcon name="book" size={30}/><h2>{t("nav.scan")}</h2><p>{t("scan.hint.select")}</p><Button type="button" onClick={() => setStep("home")}>{t("scan.choosePhoto")}</Button></Card>}
          </section>
        )}

        {step === "profile" && !profileSettingsOpen && (
          <section className="profile-layout">
            <div className="profile-intro">
              <div className="eyebrow">PERSONAL FOOD GUIDE</div>
              <h1>{t("profile.title")}</h1>
              <p>{t("profile.lead")}</p>
              <div className="promise"><strong>{t("profile.principle.title")}</strong><span>{t("profile.principle.body")}</span></div>
            </div>
            <button className="settings-entry" type="button" onClick={() => { setProfileSettingsOpen(true); window.scrollTo({ top: 0, behavior: "instant" }); }}>
              <span><strong>⚙ {t("profile.deviceSettings")}</strong></span>
              <b aria-hidden="true">›</b>
            </button>
            <Card className="profile-card">
              <FoodAllergenPicker profile={profile} setProfile={setProfile} />
              <fieldset><legend>{t("profile.diet")} <small>Diet</small></legend><div className="choice-grid diets">{dietOptions.map((option) => <button type="button" aria-pressed={profile.diets.includes(option.id)} className={profile.diets.includes(option.id) ? "selected" : ""} key={option.id} onClick={() => setProfile({ ...profile, diets: toggleValue(profile.diets, option.id) })}><span>{option.icon}</span>{t(option.labelKey)}</button>)}</div></fieldset>
              <div className="button-row"><Button variant="ghost" type="button" onClick={() => setStep(menus.length > 0 ? "scan" : "home")}>{t("common.back")}</Button><Button type="button" onClick={() => { if (menus.length > 0) { void showResults(); } else { setStep("home"); setNotice(t("profile.saved")); } }} disabled={loading}>{loading ? t("profile.saving") : menus.length > 0 ? t("profile.saveAndResults") : t("common.save")}</Button></div>
            </Card>
          </section>
        )}

        {step === "profile" && profileSettingsOpen && (
          <section className="profile-layout device-settings-screen">
            <header className="device-settings-header">
              <button type="button" aria-label={t("common.back")} onClick={() => { setProfileSettingsOpen(false); window.scrollTo({ top: 0, behavior: "instant" }); }}>‹</button>
              <div><div className="eyebrow">DEVICE & PRIVACY</div><h1>{t("profile.deviceSettings")}</h1><p>{t("profile.deviceSettingsHelp")}</p></div>
            </header>
            <Card className="profile-card settings-card">
              <section className="profile-settings-footer" aria-label={t("profile.deviceSettings")}>
                <label className="compact-setting"><span><strong>{t("profile.remember")}</strong><small>{rememberProfile ? profileExpiresAt ? t("profile.until", { date: formatDateTime(profile.language, profileExpiresAt) }) : t("profile.forDays", { count: tripDays }) : t("profile.thisTab")}</small></span><input type="checkbox" checked={rememberProfile} onChange={(event) => setRememberProfile(event.target.checked)} /></label>
                <label className={`compact-setting compact-trip ${rememberProfile ? "" : "disabled"}`}><span><strong>{t("profile.trip")}</strong><small>{t("profile.maxDays")}</small></span><select value={tripDays} disabled={!rememberProfile} onChange={(event) => setProfile((current) => ({ ...current, tripDays: Number(event.target.value) }))}>{TRIP_DAY_OPTIONS.map((days) => <option value={days} key={days}>{t("common.days", { count: days })}</option>)}</select></label>
                <label className="compact-setting"><span><strong>{t("profile.accessibility")}</strong><small>{t("profile.accessibilityHelp")}</small></span><input type="checkbox" checked={profile.accessibilityMode} onChange={(event) => setProfile({ ...profile, accessibilityMode: event.target.checked })} /></label>
                <button className="compact-setting consent-review-button" type="button" onClick={() => setReviewingConsent(true)}><span><strong>{t("profile.reviewConsent")}</strong><small>{t("profile.reviewConsentHelp")}</small></span><b>›</b></button>
                <p className={`profile-storage-line ${profileMemoryState}`}>{t(profileMemoryState === "unavailable" ? "profile.storageUnavailable" : rememberProfile ? "profile.storageDevice" : "profile.storageTab")}</p>
                <button className="delete-all-data" type="button" onClick={clearAllData}>{t("profile.deleteAll")}</button>
              </section>
            </Card>
          </section>
        )}

        {step === "nearby" && <NearbyRestaurantExplorer key={`nearby-${nearbyProfileRevision}`} profile={profile} locationSharingAllowed={locationSharingAllowed} onAllowLocationSharing={allowLocationSharing} onEditAllergies={() => setQuickProfileOpen(true)}/>}

        {step === "results" && (
          <section className="results-layout">
            <div className="results-head">
              <div><div className="eyebrow">{confirmedScanPlace?.placeName ?? (activeDataMode === "live" ? t("scan.place.notLinked") : "홍길동 식당 · SEOUL TABLE")}</div><h1>{t("results.title")}</h1><p>{t("results.lead")}</p></div>
              <div className="head-actions"><button className="button voice" type="button" onClick={speakMenuList}>🔊 {t("results.listen")}</button><button className="button ghost" type="button" onClick={() => setStep("profile")}>{t("results.edit")}</button></div>
            </div>
            <section className="applied-profile-summary" aria-label={t("results.applied")}>
              <div className="applied-profile-title"><strong>{t("results.applied")}</strong><small>{t("results.appliedHelp")}</small></div>
              <div className="applied-profile-row"><b>{t("results.allergies")}</b><div>{appliedConditions.allergies.length > 0 ? appliedConditions.allergies.map((label) => <span className="allergy" key={label}>{label}</span>) : <span className="empty">{t("common.none")}</span>}</div></div>
              <div className="applied-profile-row"><b>{t("results.diets")}</b><div>{appliedConditions.diets.length > 0 ? appliedConditions.diets.map((label) => <span className="diet" key={label}>{label}</span>) : <span className="empty">{t("common.none")}</span>}</div></div>
            </section>
            <div className="summary-grid" aria-label={t("results.summaryAria")}>
              {(["safe", "ask", "avoid"] as Verdict[]).map((verdict) => <button type="button" key={verdict} className={`summary ${verdict} ${filter === verdict ? "selected" : ""}`} onClick={() => setFilter(filter === verdict ? "all" : verdict)}><span className="status-icon">{verdictMeta[verdict].icon}</span><div><strong>{counts[verdict]}</strong><small>{t(verdictMeta[verdict].labelKey)}</small></div></button>)}
            </div>
            <div className="results-toolbar"><p><strong>{t("results.found", { count: visibleMenus.length })}</strong></p><button type="button" className={filter === "all" ? "filter active" : "filter"} onClick={() => setFilter("all")}>{t("results.all")}</button></div>
            <div className="menu-grid">
              {visibleMenus.map((menu) => {
                const meta = verdictMeta[menu.verdict];
                const compactReason = compactMenuReason(menu, profile);
                return <article className={`menu-card ${menu.verdict}`} key={menu.id}>
                  <button className="menu-main" type="button" onClick={() => setSelected(menu)}>
                    <span className="food-art" aria-hidden="true"><FoodPixelSprite food={menu} size="md"/></span>
                    <span className="menu-copy"><span className="menu-verdict-row"><StatusBadge status={verdictStatus[menu.verdict]} label={t(meta.labelKey)} icon={meta.icon}/>{compactReason && <small>{compactReason}</small>}</span><strong>{menu.name}<small>{menu.nameEn}</small></strong><span className="description">{menu.description}</span><span className="tags">{menu.ingredients.slice(0, 3).map((item) => <AllergenChip key={item.name} name={item.name}/>)}</span></span>
                    <span className="price">{formatCurrency(profile.language, menu.price)}<i>{t("results.details")}</i></span>
                  </button>
                  <div className={`menu-action-row ${menu.verdict === "ask" ? "two" : ""}`}><button className="staff-show-button" type="button" onClick={() => setStaffMenu(menu)}>💬 {t("results.showStaff")}</button>{menu.verdict === "ask" && <button className="ask-button" type="button" onClick={() => askRestaurant(menu)} disabled={loading}>{t("results.requestStore")} <span>{t("results.demo")}</span></button>}</div>
                </article>;
              })}
            </div>
            <aside className="disclaimer"><span>ⓘ</span><p><strong>{t("results.disclaimerStrong")}</strong> {t("results.disclaimer")}</p></aside>
            <section className="explore-strip"><div><span className="eyebrow">EXPLORE MORE</span><h2>{t("results.exploreTitle")}</h2><p>{t("results.exploreBody")}</p></div><div className="combo"><span>👅</span><b>+</b><span>🥢</span><b>+</b><span>💬</span><b>=</b><strong>K-food guide</strong></div></section>
          </section>
        )}
      </main>

      <input ref={cameraInput} className="sr-only" type="file" accept="image/*" capture="environment" onChange={onCameraFile} aria-label={t("scan.start")} />

      <CustomerBottomNav
        screen={step}
        onHome={() => setStep("home")}
        onNearby={() => setStep("nearby")}
        onScan={() => cameraInput.current?.click()}
        onAnalysis={() => setStep(shownMenus.length > 0 ? "results" : "scan")}
        onProfile={() => setStep("profile")}
      />

      {pending?.status === "pending" && <div className="pending-dock" role="status"><span className="pulse"/><div><strong>{t("results.pendingTitle")}</strong><small>{pending.textKo}</small></div><Link href="/partner" target="_blank">{t("results.openOwner")}</Link></div>}

      {selected && <div className="modal-backdrop" role="presentation" onMouseDown={() => setSelected(null)}>
        <section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title" onMouseDown={(event) => event.stopPropagation()}>
          <button className="modal-close" type="button" onClick={() => setSelected(null)} aria-label={t("results.detailClose")}>×</button>
          <div className="detail-hero"><span><FoodPixelSprite food={selected} size="lg"/></span><div><div className={`verdict-pill ${selected.verdict}`}>{verdictMeta[selected.verdict].icon} {t(verdictMeta[selected.verdict].labelKey)}</div><h2 id="detail-title">{selected.name}<small>{selected.nameEn}</small></h2><strong>{formatCurrency(profile.language, selected.price)}</strong></div></div>
          <section className="menu-description-card" aria-label={t("results.menuDescription")}><strong>{t("results.menuDescription")}</strong><p>{selected.description}</p></section>
          <AllergenEvidencePanel menu={selected} profile={profile} dataMode={activeDataMode}/>
          {selected.verifiedAt ? <div className="verified-box">✓ {t("results.verified", { name: selected.verifiedBy ?? "", date: formatDate(profile.language, selected.verifiedAt) })}<small>{t("results.verifiedHelp")}</small></div> : <div className="unverified-box">△ {t("results.unverified")}</div>}
          <MenuCultureGuide menu={selected} language={profile.language}/>
          <h3>{t("results.ingredients")}</h3>
          <div className="ingredient-list">{selected.ingredients.map((ingredient) => <span key={ingredient.name}>{ingredient.name}<small>{ingredient.nameEn}</small></span>)}</div>
          <div className="detail-actions"><button className="button staff full" type="button" onClick={() => setStaffMenu(selected)}>💬 {t("results.confirmMenu")}</button>{selected.verdict === "ask" && <button className="button primary full" type="button" onClick={() => askRestaurant(selected)}>{t("results.requestDemo")}</button>}</div>
        </section>
      </div>}

      {staffMenu && <StaffCommunicationCard menu={staffMenu} profile={profile} onClose={() => setStaffMenu(null)}/>}

      {quickProfileOpen && <ProfileQuickEditor
        profile={profile}
        onClose={() => setQuickProfileOpen(false)}
        onSave={(nextProfile) => {
          setProfile(nextProfile);
          setQuickProfileOpen(false);
          setNearbyProfileRevision((value) => value + 1);
          setNotice(t("profile.saved"));
        }}
      />}

      {(consent === "pending" || reviewingConsent) && <SafetyConsentGate
        language={profile.language}
        initialPreferences={reviewingConsent ? { locationSharing: locationSharingAllowed } : undefined}
        initialOnboarding={reviewingConsent ? { rememberProfile, tripDays } : undefined}
        onLanguageChange={(language) => setProfile((current) => ({ ...current, language }))}
        onAgree={agreeToSafetyNotice}
        onClose={reviewingConsent ? () => setReviewingConsent(false) : undefined}
      />}

      {loading && <div className="loading-overlay" role="status"><span className="loading-orbit"/><strong>{t("common.loading")}</strong><div className="loading-stage-row" aria-hidden="true"><i><EatSafeIcon name="camera"/></i><em/><i><EatSafeIcon name="book"/></i><em/><i><EatSafeIcon name="search"/></i></div></div>}
    </div>
    </I18nProvider>
  );
}
