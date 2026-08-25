import assert from "node:assert/strict";
import test from "node:test";
import { evaluateOcrCases } from "@/lib/ocr-evaluation";

test("OCR 평가가 메뉴명 precision·recall·가격·매장 단서·지연 시간을 계산한다", () => {
  const report = evaluateOcrCases([{
    id: "one",
    expectedMenus: [{ name: "김치찌개", price: 9000 }, { name: "된장찌개", price: 8000 }],
    predictedMenus: [{ name: "김치 찌개", price: 9000 }, { name: "순두부찌개", price: 9000 }],
    expectedRestaurantHints: { nameText: "서울식당", phoneText: "02-123-4567" },
    predictedRestaurantHints: { nameText: "서울 식당", phoneText: "02 123 4567" },
    latencyMs: 1200,
  }]);
  assert.equal(report.menuNamePrecision, .5);
  assert.equal(report.menuNameRecall, .5);
  assert.equal(report.menuNameF1, .5);
  assert.equal(report.priceAccuracy, 1);
  assert.equal(report.restaurantHintAccuracy, 1);
  assert.equal(report.exactDocumentRate, 0);
  assert.equal(report.latencyMs.p95, 1200);
});

test("완전 일치 문서는 추가 예측과 가격 오류가 없어야 한다", () => {
  const report = evaluateOcrCases([{
    id: "exact",
    expectedMenus: [{ name: "육회", price: 19000 }],
    predictedMenus: [{ name: "육회", price: 19000 }],
    latencyMs: 800,
  }]);
  assert.equal(report.exactDocumentRate, 1);
});
