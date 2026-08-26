import assert from "node:assert/strict";
import test from "node:test";
import { assessMenuEvidence, evidenceAssessment } from "@/lib/evidence-policy";
import type { MenuItem } from "@/lib/types";

function menu(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: "menu",
    storeId: "store",
    name: "테스트 메뉴",
    nameEn: "Test menu",
    price: 0,
    category: "테스트",
    description: "",
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: [],
    crossContact: [],
    ...overrides,
  };
}

test("매장 확인과 공식 브랜드 공개표만 비충돌 후보를 만들 수 있다", () => {
  assert.equal(evidenceAssessment("restaurant-verified").capabilities.canSuggestCandidate, true);
  assert.equal(evidenceAssessment("official-brand").capabilities.canSuggestCandidate, true);
  for (const level of ["brand-reference-unverified", "public-menu-only", "generic-dish-reference", "category-only", "unknown"] as const) {
    assert.equal(evidenceAssessment(level).capabilities.canSuggestCandidate, false, level);
  }
});

test("공식 브랜드 자료도 현재 지점 판매 여부를 주장하지 않는다", () => {
  const evidence = evidenceAssessment("official-brand");
  assert.equal(evidence.capabilities.canClaimBranchAvailability, false);
  assert.match(evidence.limitationKo, /지점/);
});

test("AI 추정 재료는 보수적 충돌 비교에만 쓰고 공공 메뉴명·카테고리는 쓰지 않는다", () => {
  assert.equal(evidenceAssessment("public-menu-only").capabilities.canCompareKnownConflicts, false);
  assert.equal(evidenceAssessment("generic-dish-reference").capabilities.canCompareKnownConflicts, true);
  assert.equal(evidenceAssessment("generic-dish-reference").capabilities.canSuggestCandidate, false);
  assert.equal(evidenceAssessment("category-only").capabilities.canCompareKnownConflicts, false);
});

test("메뉴 메타데이터로 근거 등급을 결정한다", () => {
  assert.equal(assessMenuEvidence(menu({ verifiedAt: "2026-08-24T00:00:00.000Z" })).level, "restaurant-verified");
  assert.equal(assessMenuEvidence(menu({
    provenance: {
      source: "franchise-disclosure",
      label: "공식표",
      dataAsOf: "2026-08-24",
      note: "",
      sourceType: "official-url",
    },
  })).level, "official-brand");
  assert.equal(assessMenuEvidence(menu({
    provenance: {
      source: "franchise-disclosure",
      label: "공식 제공 파일",
      dataAsOf: "2026-08-25",
      note: "",
      sourceType: "official-provided-workbook",
    },
  })).level, "official-brand");
  assert.equal(assessMenuEvidence(menu({ ingredients: [{ name: "밀", nameEn: "Wheat", allergens: ["wheat"] }] })).level, "generic-dish-reference");
  assert.equal(assessMenuEvidence(menu()).level, "unknown");
});
