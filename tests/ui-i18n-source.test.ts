import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const customerUiFiles = [
  "components/AppHeader.tsx",
  "components/CustomerApp.tsx",
  "components/NearbyRestaurantExplorer.tsx",
  "components/FoodAllergenPicker.tsx",
  "components/AllergenEvidencePanel.tsx",
  "components/StaffCommunicationCard.tsx",
  "components/PlaceAnswerHistory.tsx",
  "components/ProfileQuickEditor.tsx",
  "components/MenuCultureGuide.tsx",
  "components/SafetyConsentGate.tsx",
  "components/LocalizedNotFound.tsx",
];

const intentionalKorean = [
  "먹어도돼",
  "홍길동 식당 · SEOUL TABLE",
  "농진청 메뉴젠",
  "C002 보조",
  "공식 19종",
];

test("customer UI has no accidental hard-coded Korean copy", () => {
  const violations: string[] = [];
  for (const relativePath of customerUiFiles) {
    const lines = readFileSync(join(process.cwd(), relativePath), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!/[가-힣]/.test(line)) return;
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("{/*") || /\/\*.*[가-힣].*\*\//.test(line)) return;
      if (intentionalKorean.some((allowed) => line.includes(allowed))) return;
      violations.push(`${relativePath}:${index + 1}: ${trimmed}`);
    });
  }
  assert.deepEqual(violations, [], `Move customer-facing Korean copy to locales/*.json:\n${violations.join("\n")}`);
});
