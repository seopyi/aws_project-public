import assert from "node:assert/strict";
import test from "node:test";
import { MENUGEN_XML_FIXTURE } from "@/data/fixtures/menugen";
import { normalizeMenuGenEndpoint, parseMenuGenXml } from "@/lib/integrations/rda-menugen";

const official = "https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1";

test("메모의 FdFood1 base URL에 음식·재료 상세 기능 경로를 붙인다", () => {
  assert.equal(normalizeMenuGenEndpoint("https://apis.data.go.kr/1390803/AgriFood/FdFood1"), official);
});

test("완성된 음식·재료 기능 URL은 그대로 유지한다", () => {
  assert.equal(normalizeMenuGenEndpoint(official), official);
});

test("메뉴젠 XML에서 음식과 중첩 재료·알레르기 정보를 읽는다", () => {
  const parsed = parseMenuGenXml(MENUGEN_XML_FIXTURE);
  assert.equal(parsed.resultCode, "200");
  assert.equal(parsed.dishes.length, 2);
  assert.equal(parsed.dishes[0].name, "해물파전");
  assert.equal(parsed.dishes[0].ingredients.length, 7);
  assert.equal(parsed.dishes[0].ingredients.find((item) => item.name === "간장")?.allergenInfo, "대두, 밀");
});
