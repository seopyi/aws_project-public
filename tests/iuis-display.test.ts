import assert from "node:assert/strict";
import test from "node:test";
import { friendlyIsoallergenName, friendlyIuisProteinName, iuisProteinPresentation } from "@/lib/iuis-display";

test("Jug r 표준 코드를 일반 사용자가 읽을 수 있는 호두 단백질명으로 바꾼다", () => {
  assert.equal(friendlyIuisProteinName("walnut", "2S albumin seed storage protein"), "호두 2S 알부민 저장 단백질");
  assert.equal(friendlyIuisProteinName("walnut", "Vicilin (7S globulin) seed storage protein"), "호두 비실린(7S 글로불린) 저장 단백질");
});

test("쉬운 이름을 먼저 두고 WHO/IUIS 코드는 보조 정보로 보존한다", () => {
  const result = iuisProteinPresentation("peanut", { name: "Ara h 2", biochemicalName: "Conglutin (2S albumin)", molecularMass: "17 kDa" });
  assert.equal(result.title, "땅콩 2S 알부민 저장 단백질");
  assert.equal(result.standardCode, "Ara h 2");
  assert.equal(result.mass, "17 kDa");
});

test("아이소알레르겐 코드는 세부 변이라는 설명을 먼저 보여준다", () => {
  assert.equal(friendlyIsoallergenName("Jug r 1", "Jug r 1.0101"), "세부 변이 0101");
});
