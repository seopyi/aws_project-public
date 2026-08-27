import assert from "node:assert/strict";
import test from "node:test";
import { readStoredMenuAnalysis, serializeStoredMenuAnalysis } from "@/lib/menu-analysis-storage";
import { LEGACY_UNREVIEWED_DESCRIPTION } from "@/lib/dish-knowledge";
import type { JudgedMenu, MenuItem } from "@/lib/types";

const menu: MenuItem = {
  id: "scan-menu-1",
  storeId: "scan",
  name: "비빔밥",
  nameEn: "Bibimbap",
  price: 10000,
  category: "밥",
  description: "메뉴판에서 읽은 메뉴",
  emoji: "🍚",
  spiceLevel: 1,
  ingredients: [],
  crossContact: [],
};

const judged: JudgedMenu = {
  ...menu,
  verdict: "ask",
  reasons: [{ code: "not-verified-yet" }],
  evidence: {
    level: "unknown",
    labelKo: "성분 미확인",
    limitationKo: "매장에 확인해 주세요.",
    capabilities: {
      canCompareKnownConflicts: false,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "none",
    },
  },
};

test("마지막 메뉴 분석 결과를 직렬화해 새로고침 뒤 복원한다", () => {
  const savedAt = Date.UTC(2026, 7, 26, 12, 0, 0);
  const restored = readStoredMenuAnalysis(serializeStoredMenuAnalysis([menu], [judged], savedAt));
  assert.deepEqual(restored, { status: "restored", menus: [menu], judged: [judged], savedAt });
});

test("저장값이 없거나 깨졌으면 메뉴 분석 결과로 사용하지 않는다", () => {
  assert.deepEqual(readStoredMenuAnalysis(null), { status: "empty" });
  assert.deepEqual(readStoredMenuAnalysis("{broken"), { status: "invalid" });
  assert.deepEqual(readStoredMenuAnalysis(JSON.stringify({ version: 3, savedAt: Date.now(), menus: [{}], judged: [] })), { status: "invalid" });
});

test("근거를 문장으로 저장하던 예전 판은 복원하지 않는다", () => {
  const legacy = JSON.stringify({ version: 2, savedAt: Date.now(), menus: [menu], judged: [{ ...judged, reasons: ["직원 확인 필요"] }] });
  assert.deepEqual(readStoredMenuAnalysis(legacy), { status: "invalid" });
});

test("AI 설명이 없는 예전 저장 결과는 사용자에게 다시 보여주지 않는다", () => {
  const legacyMenu = { ...menu, description: LEGACY_UNREVIEWED_DESCRIPTION };
  const legacyJudged = { ...judged, description: LEGACY_UNREVIEWED_DESCRIPTION };
  const restored = readStoredMenuAnalysis(serializeStoredMenuAnalysis([legacyMenu], [legacyJudged]));
  assert.deepEqual(restored, { status: "invalid" });
});
