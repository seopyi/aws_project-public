import assert from "node:assert/strict";
import test from "node:test";
import { ALLERGEN_BY_CODE, ALLERGEN_TAXONOMY } from "@/data/allergens";
import { MENUGEN_XML_FIXTURE } from "@/data/fixtures/menugen";
import { analyzeAllergens } from "@/lib/allergen-engine";
import { parseMenuGenXml } from "@/lib/integrations/rda-menugen";

process.env.ALLERGEN_DATA_MODE = "fixture";

test("공식 taxonomy는 1~19 코드를 빠짐없이 가진다", () => {
  assert.equal(ALLERGEN_TAXONOMY.length, 19);
  assert.deepEqual(ALLERGEN_TAXONOMY.map((item) => item.code), Array.from({ length: 19 }, (_, index) => index + 1));
  assert.equal(ALLERGEN_BY_CODE.get(9)?.id, "shrimp");
  assert.equal(ALLERGEN_BY_CODE.get(17)?.id, "squid");
});

test("메뉴젠 XML에서 음식과 중첩 재료·알레르기 정보를 읽는다", () => {
  const parsed = parseMenuGenXml(MENUGEN_XML_FIXTURE);
  assert.equal(parsed.resultCode, "200");
  assert.equal(parsed.dishes.length, 2);
  assert.equal(parsed.dishes[0].name, "해물파전");
  assert.equal(parsed.dishes[0].ingredients.length, 7);
  assert.equal(parsed.dishes[0].ingredients.find((item) => item.name === "간장")?.allergenInfo, "대두, 밀");
});

test("해물파전은 근거별 신뢰도를 결합하되 매장 확인 필요를 유지한다", async () => {
  const result = await analyzeAllergens("해물파전", ["밀가루", "달걀", "오징어", "새우"]);
  assert.equal(result.requiresRestaurantConfirmation, true);
  assert.equal(result.findings.find((item) => item.allergen === "wheat")?.likelihood, "high");
  assert.equal(result.findings.find((item) => item.allergen === "egg")?.likelihood, "high");
  assert.equal(result.findings.find((item) => item.allergen === "squid")?.likelihood, "high");
  assert.equal(result.findings.find((item) => item.allergen === "shrimp")?.likelihood, "high");
  assert.ok(result.findings.find((item) => item.allergen === "wheat")?.evidence.some((item) => item.source === "rda-menugen"));
  assert.ok(result.findings.find((item) => item.allergen === "egg")?.standardDetails.some((item) => item.name === "Gal d 1"));
  assert.equal(result.sources[0].id, "rda-menugen");
  assert.ok(result.findings.every((item) => item.evidence.length > 0));
});
