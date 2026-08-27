import type { JudgedMenu, MenuItem, MenuReason } from "@/lib/types";
import { dishDescriptionNeedsRefresh } from "@/lib/dish-knowledge";

export const MENU_ANALYSIS_STORAGE_KEY = "eatsafe.menu-analysis.v2";

interface StoredMenuAnalysisEnvelope {
  version: 3;
  savedAt: number;
  menus: MenuItem[];
  judged: JudgedMenu[];
}

export type StoredMenuAnalysisResult =
  | { status: "empty" | "invalid" }
  | { status: "restored"; menus: MenuItem[]; judged: JudgedMenu[]; savedAt: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** 근거는 코드가 붙은 객체다. 문장을 저장하던 예전 판(v2) 데이터는 여기서 걸러진다. */
function isMenuReasonArray(value: unknown): value is MenuReason[] {
  return Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.code === "string");
}

function isMenuItem(value: unknown): value is MenuItem {
  if (!isRecord(value)) return false;
  return typeof value.id === "string"
    && typeof value.storeId === "string"
    && typeof value.name === "string"
    && typeof value.nameEn === "string"
    && typeof value.price === "number"
    && Number.isFinite(value.price)
    && typeof value.category === "string"
    && typeof value.description === "string"
    && typeof value.emoji === "string"
    && typeof value.spiceLevel === "number"
    && Array.isArray(value.ingredients)
    && isStringArray(value.crossContact);
}

function isJudgedMenu(value: unknown): value is JudgedMenu {
  if (!isMenuItem(value) || !isRecord(value)) return false;
  const evidence = value.evidence;
  return (value.verdict === "safe" || value.verdict === "ask" || value.verdict === "avoid")
    && isMenuReasonArray(value.reasons)
    && isRecord(evidence)
    && typeof evidence.level === "string"
    && typeof evidence.labelKo === "string"
    && typeof evidence.limitationKo === "string";
}

export function serializeStoredMenuAnalysis(menus: MenuItem[], judged: JudgedMenu[], savedAt = Date.now()): string {
  const envelope: StoredMenuAnalysisEnvelope = { version: 3, savedAt, menus, judged };
  return JSON.stringify(envelope);
}

export function readStoredMenuAnalysis(raw: string | null): StoredMenuAnalysisResult {
  if (!raw) return { status: "empty" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)
      || parsed.version !== 3
      || typeof parsed.savedAt !== "number"
      || !Number.isFinite(parsed.savedAt)
      || !Array.isArray(parsed.menus)
      || !parsed.menus.every(isMenuItem)
      || parsed.menus.some((menu) => dishDescriptionNeedsRefresh(menu.description))
      || !Array.isArray(parsed.judged)
      || !parsed.judged.every(isJudgedMenu)) {
      return { status: "invalid" };
    }
    return { status: "restored", menus: parsed.menus, judged: parsed.judged, savedAt: parsed.savedAt };
  } catch {
    return { status: "invalid" };
  }
}
