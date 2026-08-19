"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { AllergenEvidencePanel } from "@/components/AllergenEvidencePanel";
import { NearbyRestaurantExplorer } from "@/components/NearbyRestaurantExplorer";
import { FoodAllergenPicker } from "@/components/FoodAllergenPicker";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { PROFILE_STORAGE_KEY, readStoredProfile, serializeStoredProfile } from "@/lib/profile-storage";
import { summarizeProfileConditions } from "@/lib/profile-condition-summary";
import { compactMenuReason } from "@/lib/menu-verdict-display";
import { friendlyIsoallergenName, iuisProteinPresentation } from "@/lib/iuis-display";
import type { Allergen, DataSourceStatus, Diet, IuisIsoallergenDetail, IuisProteinDetail, JudgedMenu, MenuItem, Profile, Question, Verdict } from "@/lib/types";

const allergenOptions = ALLERGEN_TAXONOMY.map((item) => ({ id: item.id, label: item.labelKo, icon: item.icon }));

const dietOptions: { id: Diet; label: string; icon: string }[] = [
  { id: "halal", label: "할랄", icon: "☾" },
  { id: "vegetarian", label: "채식", icon: "🥬" },
  { id: "vegan", label: "비건", icon: "🌱" },
  { id: "no-pork", label: "돼지고기 제외", icon: "🚫" },
  { id: "no-beef", label: "소고기 제외", icon: "🚫" },
];

const verdictMeta: Record<Verdict, { label: string; icon: string; helper: string }> = {
  safe: { label: "먹을 수 있어요", icon: "✓", helper: "매장 검증 완료" },
  ask: { label: "확인이 필요해요", icon: "?", helper: "사장님께 바로 물어보세요" },
  avoid: { label: "피하는 게 좋아요", icon: "!", helper: "선택한 조건과 충돌해요" },
};

const initialProfile: Profile = { language: "ko", allergies: [], foodAllergens: [], foodProteins: [], iuisAllergens: [], diets: [], accessibilityMode: false };
type ProfileMemoryState = "loading" | "idle" | "restored" | "saved" | "expired" | "cleared" | "unavailable";
type IuisCatalogMeta = { sourceRows: number; proteins: number; isoallergens: number; importedAt: string };
type DemoMode = "fixture" | "live";
type AppStep = "scan" | "profile" | "results" | "nearby";

const exposureLabels: Record<NonNullable<IuisProteinDetail["exposure"]>, string> = {
  food: "음식 노출",
  airway: "기도 노출",
  contact: "접촉 노출",
  injection: "주입·교상 노출",
  unknown: "노출 경로 미등록",
};

function toggleValue<T extends string>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}

function formatPrice(price: number) {
  return new Intl.NumberFormat("ko-KR").format(price) + "원";
}

function formatProfileExpiry(expiresAt: number | null) {
  if (!expiresAt) return "";
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(expiresAt);
}

export default function CustomerApp() {
  const [step, setStep] = useState<AppStep>("scan");
  const [demoMode, setDemoMode] = useState<DemoMode>("fixture");
  const [activeDataMode, setActiveDataMode] = useState<DemoMode>("fixture");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [judged, setJudged] = useState<JudgedMenu[]>([]);
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [filter, setFilter] = useState<Verdict | "all">("all");
  const [selected, setSelected] = useState<JudgedMenu | null>(null);
  const [pending, setPending] = useState<Question | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [iuisCatalog, setIuisCatalog] = useState<Partial<Record<Allergen, IuisProteinDetail[]>>>({});
  const [iuisSource, setIuisSource] = useState<DataSourceStatus | null>(null);
  const [iuisCatalogMeta, setIuisCatalogMeta] = useState<IuisCatalogMeta | null>(null);
  const [iuisLoading, setIuisLoading] = useState(true);
  const [expandedAllergen, setExpandedAllergen] = useState<Allergen | null>(null);
  const [iuisQuery, setIuisQuery] = useState("");
  const [profileMemoryState, setProfileMemoryState] = useState<ProfileMemoryState>("loading");
  const [profileExpiresAt, setProfileExpiresAt] = useState<number | null>(null);
  const profileStorageReady = useRef(false);
  const lastStoredProfile = useRef(JSON.stringify(initialProfile));
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    try {
      const stored = readStoredProfile(window.localStorage.getItem(PROFILE_STORAGE_KEY));
      if (stored.status === "restored") {
        setProfile(stored.profile);
        setProfileExpiresAt(stored.expiresAt);
        setProfileMemoryState("restored");
        lastStoredProfile.current = JSON.stringify(stored.profile);
      } else {
        if (stored.status === "expired" || stored.status === "invalid") window.localStorage.removeItem(PROFILE_STORAGE_KEY);
        setProfileMemoryState(stored.status === "expired" ? "expired" : "idle");
        lastStoredProfile.current = JSON.stringify(initialProfile);
      }
    } catch {
      setProfileMemoryState("unavailable");
    } finally {
      profileStorageReady.current = true;
    }
  }, []);

  useEffect(() => {
    if (!profileStorageReady.current) return;
    const nextProfile = JSON.stringify(profile);
    if (nextProfile === lastStoredProfile.current) return;
    try {
      const stored = serializeStoredProfile(profile);
      window.localStorage.setItem(PROFILE_STORAGE_KEY, stored.raw);
      lastStoredProfile.current = nextProfile;
      setProfileExpiresAt(stored.expiresAt);
      setProfileMemoryState("saved");
    } catch {
      setProfileMemoryState("unavailable");
    }
  }, [profile]);

  function clearStoredProfile() {
    try {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      lastStoredProfile.current = JSON.stringify(initialProfile);
      setProfile(initialProfile);
      setExpandedAllergen(null);
      setProfileExpiresAt(null);
      setProfileMemoryState("cleared");
      setNotice("이 기기에 저장된 내 정보를 지웠어요.");
    } catch {
      setProfileMemoryState("unavailable");
      setNotice("브라우저 저장소를 사용할 수 없어 내 정보를 지우지 못했어요.");
    }
  }

  useEffect(() => {
    let active = true;

    async function loadIuisCatalog() {
      try {
        const response = await fetch("/api/allergens/iuis", { cache: "no-store" });
        if (!response.ok) throw new Error("WHO/IUIS 분류를 불러오지 못했습니다.");
        const data = (await response.json()) as {
          categories: { allergen: Allergen; details: IuisProteinDetail[] }[];
          source: DataSourceStatus;
          catalog: IuisCatalogMeta;
        };
        if (!active) return;
        setIuisCatalog(Object.fromEntries(data.categories.map((category) => [category.allergen, category.details])));
        setIuisSource(data.source);
        setIuisCatalogMeta(data.catalog);
      } catch {
        if (active) setIuisSource(null);
      } finally {
        if (active) setIuisLoading(false);
      }
    }

    void loadIuisCatalog();
    return () => { active = false; };
  }, []);

  function toggleAllergen(allergen: Allergen) {
    const removing = profile.allergies.includes(allergen);
    setProfile((current) => ({
      ...current,
      allergies: toggleValue(current.allergies, allergen),
      iuisAllergens: removing
        ? (current.iuisAllergens ?? []).filter((item) => item.allergen !== allergen)
        : current.iuisAllergens ?? [],
    }));
    if (removing && expandedAllergen === allergen) setExpandedAllergen(null);
    if (!removing && (iuisCatalog[allergen]?.length ?? 0) > 0) {
      setExpandedAllergen(allergen);
      setIuisQuery("");
    }
  }

  function toggleIuisAllergen(allergen: Allergen, detail: IuisProteinDetail, isoallergen?: IuisIsoallergenDetail) {
    setProfile((current) => {
      const selected = current.iuisAllergens ?? [];
      const sameProtein = (item: NonNullable<Profile["iuisAllergens"]>[number]) => item.allergen === allergen && item.name === detail.name;
      const exists = selected.some((item) => sameProtein(item) && item.isoName === isoallergen?.name);
      const next = isoallergen
        ? exists
          ? selected.filter((item) => !(sameProtein(item) && item.isoName === isoallergen.name))
          : [...selected.filter((item) => !(sameProtein(item) && !item.isoName)), { allergen, name: detail.name, biochemicalName: detail.biochemicalName, isoName: isoallergen.name, sourceSpecies: detail.sourceSpecies }]
        : exists
          ? selected.filter((item) => !sameProtein(item))
          : [...selected.filter((item) => !sameProtein(item)), { allergen, name: detail.name, biochemicalName: detail.biochemicalName, sourceSpecies: detail.sourceSpecies }];
      return {
        ...current,
        allergies: current.allergies.includes(allergen) ? current.allergies : [...current.allergies, allergen],
        iuisAllergens: next,
      };
    });
  }

  async function applyJudgement(nextMenus = menus, nextProfile = profile) {
    const response = await fetch("/api/judge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ menus: nextMenus, profile: nextProfile }),
    });
    if (!response.ok) throw new Error("판정 결과를 불러오지 못했습니다.");
    const data = (await response.json()) as { menus: JudgedMenu[] };
    setJudged(data.menus);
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
        setNotice("사장님 답변이 도착했어요. 최신 정보로 다시 판정했습니다.");
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [pending, profile, activeDataMode]);

  const counts = useMemo(() => ({
    safe: judged.filter((item) => item.verdict === "safe").length,
    ask: judged.filter((item) => item.verdict === "ask").length,
    avoid: judged.filter((item) => item.verdict === "avoid").length,
  }), [judged]);
  const savedProfileReady = profileMemoryState === "restored" || profileMemoryState === "saved";
  const appliedConditions = useMemo(() => summarizeProfileConditions(profile), [profile]);

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  function chooseDemoMode(nextMode: DemoMode) {
    setDemoMode(nextMode);
    setNotice("");
    if (nextMode === "fixture") {
      setFile(null);
      setPreview(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function scan(modeOverride: DemoMode = demoMode) {
    if (modeOverride === "live" && !file) {
      setNotice("실사용 데모는 실제 메뉴판 사진을 먼저 선택해 주세요.");
      fileInput.current?.click();
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      const body = new FormData();
      body.append("mode", modeOverride);
      if (modeOverride === "live" && file) body.append("image", file);
      const response = await fetch("/api/scan", { method: "POST", body });
      const data = (await response.json()) as { menus?: MenuItem[]; mode?: DemoMode; scanner?: string; error?: string };
      if (!response.ok || !data.menus) throw new Error(data.error ?? "메뉴를 분석하지 못했습니다.");
      setMenus(data.menus);
      setActiveDataMode(modeOverride);
      if (savedProfileReady) {
        await applyJudgement(data.menus, profile);
        setStep("results");
        setNotice(`저장된 내 조건으로 ${data.menus.length}개 메뉴를 바로 판정했어요.`);
      } else {
        setStep("profile");
        setNotice(modeOverride === "fixture" ? "목데이터 메뉴를 불러왔어요. 이제 내 조건을 선택하세요." : "실제 사진을 Bedrock이 구조화했어요. 이제 내 조건을 선택하세요.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "오류가 발생했습니다.");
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
      if (!response.ok || !data.question) throw new Error(data.error ?? "질문을 보내지 못했습니다.");
      setPending(data.question);
      setSelected(null);
      setNotice("사장님께 질문을 보냈어요. 이 화면은 3초마다 답변을 확인합니다.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "질문을 보내지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function speakMenuList() {
    const text = `총 ${judged.length}개 메뉴가 있습니다. ` + judged.map((item, index) => `${index + 1}번, ${item.name}, ${formatPrice(item.price)}. ${verdictMeta[item.verdict].label}.`).join(" ");
    try {
      const response = await fetch(`/api/speech?language=${profile.language}&text=${encodeURIComponent(text)}`);
      if (response.headers.get("content-type")?.includes("audio")) {
        const audio = new Audio(URL.createObjectURL(await response.blob()));
        await audio.play();
        return;
      }
    } catch { /* 브라우저 음성으로 폴백 */ }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = profile.language === "ko" ? "ko-KR" : "en-US";
    window.speechSynthesis.speak(utterance);
  }

  const visibleMenus = filter === "all" ? judged : judged.filter((item) => item.verdict === filter);
  const activeIuisDetails = expandedAllergen ? iuisCatalog[expandedAllergen] ?? [] : [];
  const normalizedIuisQuery = iuisQuery.trim().toLowerCase();
  const visibleIuisDetails = normalizedIuisQuery
    ? activeIuisDetails.filter((detail) => [detail.name, detail.biochemicalName, detail.commonName, detail.sourceSpecies, ...(detail.isoallergens?.map((item) => item.name) ?? [])].some((value) => value?.toLowerCase().includes(normalizedIuisQuery)))
    : activeIuisDetails;
  const activeIsoallergenCount = activeIuisDetails.reduce((count, detail) => count + (detail.isoallergens?.length ?? 0), 0);

  return (
    <div className={profile.accessibilityMode ? "app-shell accessibility" : "app-shell"}>
      <AppHeader accessibility={profile.accessibilityMode} onAccessibility={() => setProfile((current) => ({ ...current, accessibilityMode: !current.accessibilityMode }))} />
      <main>
        {step !== "nearby" && <ol className="stepper" aria-label="이용 단계">
          {["스캔하기", "조건 선택", "결과 확인", "매장 확인", "더 알아보기"].map((label, index) => {
            const active = (step === "scan" ? 0 : step === "profile" ? 1 : 2) >= index;
            return <li className={active ? "active" : ""} key={label}><span>{index + 1}</span>{label}</li>;
          })}
        </ol>}

        {notice && <div className="notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="알림 닫기">×</button></div>}

        {step === "scan" && (
          <section className="hero-grid">
            <div className="hero-copy">
              <div className="eyebrow">YOUR AI GUIDE TO EATING KOREA</div>
              <h1>한식이 보이면?<br /><em>그냥 찍으세요.</em></h1>
              <p>메뉴판 한 장을 읽고, 알레르기와 식이 조건에 맞춰<br />먹을 수 있는 메뉴만 다시 보여드려요.</p>
              <div className="feature-list">
                <article><span>📷</span><div><strong>무엇이든 스캔</strong><small>메뉴판 · 음식 · 제품 · 재료</small></div></article>
                <article><span>✓</span><div><strong>내 조건으로 이해</strong><small>알레르기 · 종교 · 채식 기준</small></div></article>
                <article><span>🔊</span><div><strong>듣고 탐색</strong><small>큰 글씨 · 고대비 · 음성 메뉴</small></div></article>
              </div>
            </div>

            <div className="scan-card">
              <div className="phone-top"><span>☰</span><strong>⌂ EatSafe Lens</strong><span>⚙</span></div>
              <div className="demo-mode-switch" role="group" aria-label="데모 데이터 모드">
                <button className={demoMode === "fixture" ? "selected" : ""} type="button" onClick={() => chooseDemoMode("fixture")} aria-pressed={demoMode === "fixture"}><span>🧪</span><strong>목데이터 데모</strong><small>사진·API 없이</small></button>
                <button className={demoMode === "live" ? "selected" : ""} type="button" onClick={() => chooseDemoMode("live")} aria-pressed={demoMode === "live"}><span>📡</span><strong>실사용 데모</strong><small>실제 사진·API</small></button>
              </div>
              <div className={`demo-mode-status ${demoMode}`}><i />{demoMode === "fixture" ? "고정 응답으로 전체 흐름을 안정적으로 시연해요." : "Bedrock과 실제 데이터 API만 사용해요. 실패 시 그대로 알려드려요."}</div>
              <button className={`camera-view ${preview ? "has-preview" : ""} ${demoMode}`} type="button" onClick={() => demoMode === "live" ? fileInput.current?.click() : void scan("fixture")} aria-label={demoMode === "live" ? "메뉴판 사진 선택" : "목데이터 스캔 시작"}>
                {preview && demoMode === "live" ? <img src={preview} alt="선택한 메뉴판 미리보기" /> : <div className="dish-illustration"><span>{demoMode === "live" ? "📷" : "🍜"}</span><small>{demoMode === "live" ? <>실제 메뉴판 사진을<br />선택해 주세요</> : <>샘플 메뉴판 준비 완료<br />눌러서 바로 시작</>}</small></div>}
                <i className="corner tl"/><i className="corner tr"/><i className="corner bl"/><i className="corner br"/>
              </button>
              <input ref={fileInput} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" capture="environment" onChange={onFile} />
              <div className="scan-actions">
                <button className="gallery-button" type="button" onClick={() => fileInput.current?.click()} disabled={demoMode === "fixture"} aria-label="갤러리에서 선택">▧</button>
                <button className="shutter" type="button" onClick={() => void scan()} disabled={loading} aria-label="메뉴 스캔 시작"><span /></button>
                <span className={`demo-chip ${demoMode}`}>{demoMode === "fixture" ? "MOCK" : "LIVE"}</span>
              </div>
              <p className="scan-hint">{demoMode === "fixture" ? savedProfileReady ? "저장된 내 조건으로 바로 메뉴를 확인해요." : "셔터를 누르면 바로 내 조건 단계로 넘어가요." : preview ? savedProfileReady ? "사진 준비 완료 · 저장된 내 조건으로 바로 판정해요." : "사진 준비 완료 · 셔터를 눌러 실연동 분석을 시작하세요." : "사진을 선택한 뒤 셔터를 눌러 주세요."}</p>
            </div>
          </section>
        )}

        {step === "profile" && (
          <section className="profile-layout">
            <div className="profile-intro">
              <span className="round-icon">🧭</span>
              <span className={`flow-mode-badge ${activeDataMode}`}>{activeDataMode === "fixture" ? "🧪 목데이터 흐름" : "📡 실사용 흐름"}</span>
              <div className="eyebrow">PERSONAL FOOD GUIDE</div>
              <h1>무엇을 피해야 하나요?</h1>
              <p>선택한 조건은 서버가 아닌 이 기기에만 4일 동안 저장돼요. 선택하지 않아도 모든 메뉴를 볼 수 있습니다.</p>
              <div className="promise"><strong>안전 원칙</strong><span>매장 확인 전에는 어떤 메뉴도 초록색으로 표시하지 않아요.</span></div>
            </div>
            <div className="profile-card">
              <div className={`profile-memory ${profileMemoryState}`} role="status">
                <span aria-hidden="true">{profileMemoryState === "unavailable" ? "!" : "🔒"}</span>
                <div>
                  <strong>{profileMemoryState === "restored" ? "저장된 내 정보를 불러왔어요" : profileMemoryState === "saved" ? "내 정보를 이 기기에 저장했어요" : profileMemoryState === "expired" ? "지난 저장 정보는 자동으로 지웠어요" : profileMemoryState === "cleared" ? "저장된 내 정보를 지웠어요" : profileMemoryState === "unavailable" ? "브라우저 저장소를 사용할 수 없어요" : profileMemoryState === "loading" ? "저장 정보를 확인하고 있어요" : "선택한 내 정보를 4일간 기억해요"}</strong>
                  <small>{profileExpiresAt ? `${formatProfileExpiry(profileExpiresAt)}까지 · 서버 전송 없음` : "알레르기·WHO 상세·식이 조건을 이 브라우저에만 보관"}</small>
                </div>
                {(profileMemoryState === "restored" || profileMemoryState === "saved") && <button type="button" onClick={clearStoredProfile}>내 정보 지우기</button>}
              </div>
              <fieldset><legend>언어 <small>Language</small></legend><div className="segmented"><button type="button" className={profile.language === "ko" ? "selected" : ""} onClick={() => setProfile({ ...profile, language: "ko" })}>한국어</button><button type="button" className={profile.language === "en" ? "selected" : ""} onClick={() => setProfile({ ...profile, language: "en" })}>English</button></div></fieldset>
              <FoodAllergenPicker profile={profile} setProfile={setProfile} />
              <fieldset className="allergen-fieldset" hidden>
                <legend>알레르기 <small>식약처 19종 → WHO/IUIS 상세</small></legend>
                <p className="field-help">먼저 식품군을 고르세요. 진단서에 단백질명이 적혀 있을 때만 상세 분류를 추가하면 됩니다.</p>
                <div className="choice-grid allergens">
                  {allergenOptions.map((option) => {
                    const details = iuisCatalog[option.id] ?? [];
                    const detailCount = (profile.iuisAllergens ?? []).filter((item) => item.allergen === option.id).length;
                    const selectedAllergen = profile.allergies.includes(option.id);
                    const expanded = expandedAllergen === option.id;
                    return (
                      <div className={`allergen-option ${selectedAllergen ? "selected" : ""}`} key={option.id}>
                        <button type="button" className="allergen-main" aria-pressed={selectedAllergen} onClick={() => toggleAllergen(option.id)}>
                          <span>{option.icon}</span>{option.label}
                        </button>
                        {details.length > 0 ? (
                          <button
                            type="button"
                            className="allergen-detail-trigger"
                            aria-expanded={expanded}
                            onClick={() => { setExpandedAllergen(expanded ? null : option.id); setIuisQuery(""); }}
                          >
                            {detailCount > 0 ? `선택 ${detailCount}개` : `상세 ${details.length}개`}<span aria-hidden="true">{expanded ? "⌃" : "⌄"}</span>
                          </button>
                        ) : (
                          <small className="no-iuis-detail">{iuisLoading ? "상세 확인 중" : "상세 분류 없음"}</small>
                        )}
                      </div>
                    );
                  })}
                </div>
                {expandedAllergen && (iuisCatalog[expandedAllergen]?.length ?? 0) > 0 && (
                  <section className="iuis-picker" aria-label={`${allergenOptions.find((item) => item.id === expandedAllergen)?.label} WHO/IUIS 단백질 상세 선택`}>
                    <div className="iuis-picker-head">
                      <div>
                        <strong>{allergenOptions.find((item) => item.id === expandedAllergen)?.label} 상세 단백질</strong>
                        <small>표준 단백질 {activeIuisDetails.length}개 · 아이소알레르겐 {activeIsoallergenCount}개</small>
                      </div>
                      <span className={`source-dot ${iuisSource?.mode === "live" ? "live" : ""}`}>{iuisSource?.mode === "live" ? "공식 목록 연결됨" : "내장 목록"}</span>
                    </div>
                    <p>검사 결과지에 적힌 이름이 있을 때만 선택하세요. 아래 연구 문구는 참여자 집단의 IgE 반응 근거이며 개인 진단이나 위험 확률이 아닙니다.</p>
                    <label className="iuis-search">
                      <span aria-hidden="true">⌕</span>
                      <input value={iuisQuery} onChange={(event) => setIuisQuery(event.target.value)} placeholder="예: Ara h 2, Ovomucoid, Tropomyosin" aria-label="WHO/IUIS 단백질 검색" />
                      {iuisQuery && <button type="button" onClick={() => setIuisQuery("")} aria-label="검색어 지우기">×</button>}
                    </label>
                    <div className="iuis-result-count">{visibleIuisDetails.length}개 단백질 표시 · 상세 선택을 해도 부모 식품군 보호는 유지</div>
                    <div className="iuis-option-grid">
                      {visibleIuisDetails.map((detail) => {
                        const protein = iuisProteinPresentation(expandedAllergen, detail);
                        const selectedDetail = (profile.iuisAllergens ?? []).some((item) => item.allergen === expandedAllergen && item.name === detail.name && !item.isoName);
                        const selectedProtein = (profile.iuisAllergens ?? []).some((item) => item.allergen === expandedAllergen && item.name === detail.name);
                        return (
                          <article className={`iuis-protein-card ${selectedProtein ? "selected" : ""}`} key={`${expandedAllergen}-${detail.name}`}>
                            <button
                              type="button"
                              className={`iuis-option ${selectedDetail ? "selected" : ""}`}
                              aria-pressed={selectedDetail}
                              onClick={() => toggleIuisAllergen(expandedAllergen, detail)}
                            >
                              <span className="iuis-check" aria-hidden="true">{selectedDetail ? "✓" : "+"}</span>
                              <strong>{protein.title}</strong>
                              <span><b className="iuis-standard-code">{protein.standardCode}</b> · {protein.technical}</span>
                              <small>{[protein.mass, detail.exposure ? exposureLabels[detail.exposure] : undefined].filter(Boolean).join(" · ")}</small>
                            </button>
                            {(detail.isoallergens?.length ?? 0) > 0 && <details className="isoallergen-panel">
                              <summary>아이소알레르겐·변이 {detail.isoallergens?.length}개 선택</summary>
                              <div className="isoallergen-grid">
                                {detail.isoallergens?.map((isoallergen) => {
                                  const selectedIsoallergen = (profile.iuisAllergens ?? []).some((item) => item.allergen === expandedAllergen && item.name === detail.name && item.isoName === isoallergen.name);
                                  return <button type="button" className={selectedIsoallergen ? "selected" : ""} aria-pressed={selectedIsoallergen} key={isoallergen.name} onClick={() => toggleIuisAllergen(expandedAllergen, detail, isoallergen)}><strong>{friendlyIsoallergenName(detail.name, isoallergen.name)}</strong><small>{isoallergen.name} · {[isoallergen.proteinAccession && `Protein ${isoallergen.proteinAccession}`, isoallergen.uniprotAccession && `UniProt ${isoallergen.uniprotAccession}`].filter(Boolean).join(" · ") || "등록 서열 정보 없음"}</small></button>;
                                })}
                              </div>
                            </details>}
                            {(detail.allergenicity || detail.allergenicityReferences?.length) && <details className="iuis-research">
                              <summary>연구 근거·등록 정보 보기</summary>
                              {detail.allergenicity && <p>{detail.allergenicity}</p>}
                              <div>{detail.allergenicityReferences?.map((reference) => <a href={`https://pubmed.ncbi.nlm.nih.gov/${reference}/`} target="_blank" rel="noreferrer" key={reference}>PubMed {reference}</a>)}<a href={detail.officialUrl} target="_blank" rel="noreferrer">WHO/IUIS 등록 원문</a></div>
                            </details>}
                          </article>
                        );
                      })}
                      {visibleIuisDetails.length === 0 && <p className="iuis-no-results">일치하는 단백질명이나 아이소알레르겐이 없어요.</p>}
                    </div>
                    <div className="iuis-catalog-note">업로드한 joint table 기준 {iuisCatalogMeta?.sourceRows.toLocaleString("ko-KR") ?? "-"}행 · 앱 연결 단백질 {iuisCatalogMeta?.proteins ?? "-"}개 · 아이소알레르겐 {iuisCatalogMeta?.isoallergens ?? "-"}개</div>
                  </section>
                )}
              </fieldset>
              <fieldset><legend>식이 조건 <small>Diet</small></legend><div className="choice-grid diets">{dietOptions.map((option) => <button type="button" aria-pressed={profile.diets.includes(option.id)} className={profile.diets.includes(option.id) ? "selected" : ""} key={option.id} onClick={() => setProfile({ ...profile, diets: toggleValue(profile.diets, option.id) })}><span>{option.icon}</span>{option.label}</button>)}</div></fieldset>
              <label className="a11y-toggle"><span><strong>🔊 접근성 모드</strong><small>큰 글씨·고대비·결과 음성 안내</small></span><input type="checkbox" checked={profile.accessibilityMode} onChange={(event) => setProfile({ ...profile, accessibilityMode: event.target.checked })} /></label>
              <div className="button-row"><button className="button ghost" type="button" onClick={() => setStep("scan")}>이전</button><button className="button primary" type="button" onClick={() => { if (menus.length > 0) { void showResults(); } else { setStep("scan"); setNotice("내 정보가 이 기기에 4일 동안 저장됐어요."); } }} disabled={loading}>{loading ? "판정 중…" : menus.length > 0 ? `${menus.length}개 메뉴 확인하기 →` : "저장하고 홈으로 →"}</button></div>
            </div>
          </section>
        )}

        {step === "nearby" && <NearbyRestaurantExplorer profile={profile} demoMode={demoMode} onModeChange={chooseDemoMode} onEditAllergies={() => setStep("profile")}/>} 

        {step === "results" && (
          <section className="results-layout">
            <div className="results-head">
              <div><div className="eyebrow">홍길동 식당 · SEOUL TABLE</div><h1>내가 먹을 수 있는 메뉴</h1><p>AI 추정과 매장 검증을 구분해 보여드려요.</p></div>
              <div className="head-actions"><button className="button voice" type="button" onClick={speakMenuList}>🔊 메뉴 전체 듣기</button><button className="button ghost" type="button" onClick={() => setStep("profile")}>조건 수정</button></div>
            </div>
            <section className="applied-profile-summary" aria-label="판정에 적용한 내 조건">
              <div className="applied-profile-title"><strong>판정에 적용한 내 조건</strong><small>실제 판정에 사용한 항목이에요.</small></div>
              <div className="applied-profile-row"><b>알레르기</b><div>{appliedConditions.allergies.length > 0 ? appliedConditions.allergies.map((label) => <span className="allergy" key={label}>{label}</span>) : <span className="empty">없음</span>}</div></div>
              <div className="applied-profile-row"><b>식이 조건</b><div>{appliedConditions.diets.length > 0 ? appliedConditions.diets.map((label) => <span className="diet" key={label}>{label}</span>) : <span className="empty">없음</span>}</div></div>
            </section>
            <div className="summary-grid" aria-label="판정 요약">
              {(["safe", "ask", "avoid"] as Verdict[]).map((verdict) => <button type="button" key={verdict} className={`summary ${verdict} ${filter === verdict ? "selected" : ""}`} onClick={() => setFilter(filter === verdict ? "all" : verdict)}><span className="status-icon">{verdictMeta[verdict].icon}</span><div><strong>{counts[verdict]}</strong><small>{verdictMeta[verdict].label}</small></div></button>)}
            </div>
            <div className="results-toolbar"><p><strong>{visibleMenus.length}개</strong> 메뉴를 찾았어요</p><button type="button" className={filter === "all" ? "filter active" : "filter"} onClick={() => setFilter("all")}>전체 보기</button></div>
            <div className="menu-grid">
              {visibleMenus.map((menu) => {
                const meta = verdictMeta[menu.verdict];
                const compactReason = compactMenuReason(menu, profile);
                return <article className={`menu-card ${menu.verdict}`} key={menu.id}>
                  <button className="menu-main" type="button" onClick={() => setSelected(menu)}>
                    <span className="food-art" aria-hidden="true">{menu.emoji}</span>
                    <span className="menu-copy"><span className="menu-verdict-row"><span className={`verdict-pill ${menu.verdict}`}>{meta.icon} {meta.label}</span>{compactReason && <small>{compactReason}</small>}</span><strong>{menu.name}<small>{menu.nameEn}</small></strong><span className="description">{menu.description}</span><span className="tags">{menu.ingredients.slice(0, 3).map((item) => <i key={item.name}>{item.name}</i>)}</span></span>
                    <span className="price">{formatPrice(menu.price)}<i>자세히 →</i></span>
                  </button>
                  {menu.verdict === "ask" && <button className="ask-button" type="button" onClick={() => askRestaurant(menu)} disabled={loading}>사장님께 바로 물어보기 <span>약 3초</span></button>}
                </article>;
              })}
            </div>
            <aside className="disclaimer"><span>ⓘ</span><p><strong>알레르기가 심한 경우 반드시 직원에게 다시 확인해 주세요.</strong> AI 추정은 참고 정보이며, 초록색 표시는 매장 검증 정보가 있을 때만 사용합니다.</p></aside>
            <section className="explore-strip"><div><span className="eyebrow">EXPLORE MORE</span><h2>한국인은 이렇게 먹어요</h2><p>비빔밥은 숟가락으로 골고루 비비고, 김치는 곁들여 드세요.</p></div><div className="combo"><span>🍚</span><b>+</b><span>🥚</span><b>+</b><span>🥬</span><b>=</b><strong>Best combo!</strong></div></section>
          </section>
        )}
      </main>

      <nav className="mobile-tabbar" aria-label="앱 하단 메뉴">
        <button className={step === "scan" ? "active" : ""} type="button" onClick={() => setStep("scan")} aria-current={step === "scan" ? "page" : undefined}><span>⌂</span><small>홈</small></button>
        <button className={step === "nearby" ? "active" : ""} type="button" onClick={() => setStep("nearby")} aria-current={step === "nearby" ? "page" : undefined}><span>⌖</span><small>주변 추천</small></button>
        <button className="scan-tab" type="button" onClick={() => { if (step !== "scan") setStep("scan"); else if (demoMode === "live") fileInput.current?.click(); else void scan("fixture"); }} aria-label="메뉴판 촬영 또는 선택"><span>📷</span><small>스캔</small></button>
        <button className={step === "profile" ? "active" : ""} type="button" onClick={() => setStep("profile")} aria-current={step === "profile" ? "page" : undefined}><span>♡</span><small>내 조건</small></button>
        <Link href="/partner"><span>◎</span><small>매장</small></Link>
      </nav>

      {pending?.status === "pending" && <div className="pending-dock" role="status"><span className="pulse"/><div><strong>사장님 답변을 기다리고 있어요</strong><small>{pending.textKo}</small></div><Link href="/partner" target="_blank">사장님 화면 열기 ↗</Link></div>}

      {selected && <div className="modal-backdrop" role="presentation" onMouseDown={() => setSelected(null)}><section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" type="button" onClick={() => setSelected(null)} aria-label="상세 닫기">×</button><div className="detail-hero"><span>{selected.emoji}</span><div><div className={`verdict-pill ${selected.verdict}`}>{verdictMeta[selected.verdict].icon} {verdictMeta[selected.verdict].label}</div><h2 id="detail-title">{selected.name}<small>{selected.nameEn}</small></h2><strong>{formatPrice(selected.price)}</strong></div></div><p>{selected.description}</p><h3>판정 이유</h3><ul className="reason-list">{selected.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul><h3>주요 재료</h3><div className="ingredient-list">{selected.ingredients.map((ingredient) => <span key={ingredient.name}>{ingredient.name}<small>{ingredient.nameEn}</small></span>)}</div><AllergenEvidencePanel menu={selected} profile={profile} dataMode={activeDataMode}/>{selected.verifiedAt ? <div className="verified-box">✓ {selected.verifiedBy} 확인 · {new Date(selected.verifiedAt).toLocaleDateString("ko-KR")}</div> : <div className="unverified-box">△ 아직 매장 검증 전입니다.</div>}{selected.verdict === "ask" && <button className="button primary full" type="button" onClick={() => askRestaurant(selected)}>사장님께 바로 물어보기</button>}</section></div>}

      {loading && <div className="loading-overlay" role="status"><span/><strong>잠시만 기다려 주세요</strong></div>}
    </div>
  );
}
