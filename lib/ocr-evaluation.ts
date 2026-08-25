import { normalizeDishName } from "@/lib/dish-knowledge";
import type { ScanRestaurantHints } from "@/lib/types";

export interface OcrExpectedMenu {
  name: string;
  price?: number;
}

export interface OcrPredictedMenu {
  name: string;
  price: number;
}

export interface OcrEvaluationCase {
  id: string;
  expectedMenus: OcrExpectedMenu[];
  predictedMenus: OcrPredictedMenu[];
  expectedRestaurantHints?: ScanRestaurantHints;
  predictedRestaurantHints?: ScanRestaurantHints;
  latencyMs: number;
}

export interface OcrEvaluationReport {
  caseCount: number;
  expectedMenuCount: number;
  predictedMenuCount: number;
  matchedMenuCount: number;
  menuNamePrecision: number;
  menuNameRecall: number;
  menuNameF1: number;
  exactDocumentRate: number;
  priceAccuracy: number | null;
  restaurantHintAccuracy: number | null;
  latencyMs: { average: number; p50: number; p95: number };
  cases: Array<{
    id: string;
    expected: number;
    predicted: number;
    matched: number;
    exactDocument: boolean;
    latencyMs: number;
  }>;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Number((numerator / denominator).toFixed(4));
}

function percentile(values: number[], percentileValue: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * percentileValue) - 1)];
}

function normalizedHint(value: string | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function evaluateOcrCases(items: OcrEvaluationCase[]): OcrEvaluationReport {
  let expectedMenuCount = 0;
  let predictedMenuCount = 0;
  let matchedMenuCount = 0;
  let exactDocuments = 0;
  let comparedPrices = 0;
  let correctPrices = 0;
  let comparedHints = 0;
  let correctHints = 0;

  const cases = items.map((item) => {
    expectedMenuCount += item.expectedMenus.length;
    predictedMenuCount += item.predictedMenus.length;
    const remainingPredictions = item.predictedMenus.map((menu, index) => ({ menu, index }));
    let matched = 0;
    let allMatchedPricesCorrect = true;

    for (const expected of item.expectedMenus) {
      const expectedName = normalizeDishName(expected.name);
      const matchIndex = remainingPredictions.findIndex(({ menu }) => normalizeDishName(menu.name) === expectedName);
      if (matchIndex < 0) {
        allMatchedPricesCorrect = false;
        continue;
      }
      const [{ menu }] = remainingPredictions.splice(matchIndex, 1);
      matched += 1;
      matchedMenuCount += 1;
      if (expected.price !== undefined) {
        comparedPrices += 1;
        if (menu.price === expected.price) correctPrices += 1;
        else allMatchedPricesCorrect = false;
      }
    }

    for (const key of ["nameText", "phoneText", "addressText"] as const) {
      const expected = item.expectedRestaurantHints?.[key];
      if (!expected) continue;
      comparedHints += 1;
      if (normalizedHint(item.predictedRestaurantHints?.[key]) === normalizedHint(expected)) correctHints += 1;
    }

    const exactDocument = matched === item.expectedMenus.length
      && remainingPredictions.length === 0
      && allMatchedPricesCorrect;
    if (exactDocument) exactDocuments += 1;
    return {
      id: item.id,
      expected: item.expectedMenus.length,
      predicted: item.predictedMenus.length,
      matched,
      exactDocument,
      latencyMs: item.latencyMs,
    };
  });

  const precision = ratio(matchedMenuCount, predictedMenuCount);
  const recall = ratio(matchedMenuCount, expectedMenuCount);
  const f1 = precision + recall === 0 ? 0 : Number((2 * precision * recall / (precision + recall)).toFixed(4));
  const latencies = items.map((item) => item.latencyMs);
  return {
    caseCount: items.length,
    expectedMenuCount,
    predictedMenuCount,
    matchedMenuCount,
    menuNamePrecision: precision,
    menuNameRecall: recall,
    menuNameF1: f1,
    exactDocumentRate: ratio(exactDocuments, items.length),
    priceAccuracy: comparedPrices > 0 ? ratio(correctPrices, comparedPrices) : null,
    restaurantHintAccuracy: comparedHints > 0 ? ratio(correctHints, comparedHints) : null,
    latencyMs: {
      average: latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : 0,
      p50: percentile(latencies, .5),
      p95: percentile(latencies, .95),
    },
    cases,
  };
}
