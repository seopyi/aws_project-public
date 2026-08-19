import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMenuGenEndpoint } from "@/lib/integrations/rda-menugen";

const official = "https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1";

test("메모의 FdFood1 base URL에 음식·재료 상세 기능 경로를 붙인다", () => {
  assert.equal(normalizeMenuGenEndpoint("https://apis.data.go.kr/1390803/AgriFood/FdFood1"), official);
});

test("완성된 음식·재료 기능 URL은 그대로 유지한다", () => {
  assert.equal(normalizeMenuGenEndpoint(official), official);
});
