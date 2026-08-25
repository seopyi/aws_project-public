import assert from "node:assert/strict";
import test from "node:test";
import { parseMenuDocument } from "@/lib/scan";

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
