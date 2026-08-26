import assert from "node:assert/strict";
import test from "node:test";
import { parseMenuDocument } from "@/lib/scan";
import type { ClovaOcrDocument } from "@/lib/integrations/clova-ocr";

test("메뉴판에서 실제로 읽힌 상호·전화번호·주소와 메뉴를 분리한다", () => {
  const extracted = parseMenuDocument(JSON.stringify({
    restaurant: { nameText: "오후의 파스타", phoneText: "02-123-4567", addressText: "서울 강남구" },
    menus: [{ name: "봉골레 파스타", price: 16000, category: "파스타" }],
  }));
  assert.deepEqual(extracted.restaurantHints, {
    nameText: "오후의 파스타",
    phoneText: "02-123-4567",
    addressText: "서울 강남구",
  });
  assert.deepEqual(extracted.menus, [{ name: "봉골레 파스타", price: 16000, category: "파스타" }]);
});

test("사진에서 매장 단서를 읽지 못하면 빈 값을 추정 정보로 저장하지 않는다", () => {
  const extracted = parseMenuDocument(JSON.stringify({
    restaurant: { nameText: "", phoneText: "", addressText: "" },
    menus: [{ name: "김치찌개", price: 9000 }],
  }));
  assert.equal(extracted.restaurantHints, undefined);
});

test("CLOVA 글자와 높은 신뢰도로 일치한 메뉴명만 검증된 것으로 표시한다", () => {
  const ocr: ClovaOcrDocument = {
    fields: [
      { index: 0, text: "떡볶이", confidence: 0.97, vertices: [] },
      { index: 1, text: "9,000", confidence: 0.99, vertices: [] },
    ],
  };
  const extracted = parseMenuDocument(JSON.stringify({
    menus: [{ name: "떡볶이", price: 9000, sourceFieldIndexes: [0, 1] }],
  }), ocr);
  assert.equal(extracted.menus[0].ocrVerified, true);
  assert.equal(extracted.menus[0].ocrConfidence, 0.98);
});

test("OCR 원문을 AI가 임의 교정하거나 신뢰도가 낮으면 메뉴 지식 생성을 허용하지 않는다", () => {
  const ocr: ClovaOcrDocument = {
    fields: [{ index: 0, text: "떡봅개", confidence: 0.62, vertices: [] }],
  };
  const extracted = parseMenuDocument(JSON.stringify({
    menus: [{ name: "떡볶이", price: 9000, sourceFieldIndexes: [0] }],
  }), ocr);
  assert.equal(extracted.menus[0].ocrVerified, false);
  assert.equal(extracted.menus[0].ocrConfidence, 0.62);
});
