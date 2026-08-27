import assert from "node:assert/strict";
import { test } from "node:test";
import {
  builtInReferenceFacts,
  dietViolationsFromAllergens,
  hasUnverifiedAllergenEstimate,
  resolveIngredientAllergens,
  resolveIngredientListAllergens,
} from "@/lib/ingredient-allergen-resolution";
import type { Ingredient, IngredientAllergenEvidence } from "@/lib/types";

function ingredient(value: Partial<Ingredient> & { name: string }): Ingredient {
  return { nameEn: value.name, ...value };
}

test("기준 데이터가 재료를 알면 AI 추정 알레르겐을 대체한다", () => {
  const facts: IngredientAllergenEvidence[] = [
    { source: "rda-menugen", allergens: ["milk"], detail: "메뉴젠 표준 재료 생크림" },
  ];
  const resolved = resolveIngredientAllergens(
    ingredient({ name: "생크림", allergens: ["milk", "peanut"] }),
    facts,
  );

  assert.deepEqual(resolved.allergens, ["milk"]);
  assert.equal(resolved.allergenSource, "rda-menugen");
  // AI만 주장한 땅콩은 버리지 않고 확인 대상으로 남긴다.
  assert.deepEqual(resolved.unverifiedAllergens, ["peanut"]);
});

test("기준 데이터가 모르는 재료의 AI 추정은 확인 후보로만 유지한다", () => {
  const resolved = resolveIngredientAllergens(
    ingredient({ name: "특제소스", allergens: ["soy"] }),
    [],
  );

  assert.equal(resolved.allergens, undefined);
  assert.equal(resolved.allergenSource, "ai-estimate");
  assert.deepEqual(resolved.unverifiedAllergens, ["soy"]);
});

test("여러 기준 자료의 알레르겐은 합집합으로 확정한다", () => {
  // 메뉴젠에 등록된 알레르겐이 없어도 자체 Ingredient DB가 아는 간장은 대두·밀을 유지해야 한다.
  const facts: IngredientAllergenEvidence[] = [
    { source: "rda-menugen", allergens: [], detail: "메뉴젠 표준 재료 간장 · 등록된 알레르겐 없음" },
  ];
  const resolved = resolveIngredientAllergens(ingredient({ name: "간장", allergens: [] }), facts);

  assert.deepEqual([...resolved.allergens ?? []].sort(), ["soy", "wheat"]);
  assert.equal(resolved.unverifiedAllergens, undefined);
});

test("기준 데이터가 알레르겐 없음을 확인하면 AI 주장만 남는다", () => {
  const facts: IngredientAllergenEvidence[] = [
    { source: "rda-menugen", allergens: [], detail: "메뉴젠 표준 재료 무 · 등록된 알레르겐 없음" },
  ];
  const resolved = resolveIngredientAllergens(
    ingredient({ name: "무", allergens: ["milk"] }),
    facts,
  );

  assert.deepEqual(resolved.allergens, []);
  assert.deepEqual(resolved.unverifiedAllergens, ["milk"]);
});

test("식약처 C002 보조 근거만으로는 AI 추정을 대체하지 않는다", () => {
  const facts: IngredientAllergenEvidence[] = [
    { source: "reference-db", allergens: ["wheat"], detail: "C002 신고 원재료 사례" },
  ];
  const resolved = resolveIngredientAllergens(
    ingredient({ name: "특제분말", allergens: ["soy"] }),
    facts,
  );

  // 보조 근거는 확인 후보를 늘리지만 확정 알레르겐으로 승격되지 않는다.
  assert.equal(resolved.allergens, undefined);
  assert.deepEqual([...resolved.unverifiedAllergens ?? []].sort(), ["soy", "wheat"]);
  assert.equal(resolved.allergenSource, "ai-estimate");
});

test("권위 자료가 있어도 C002 보조 알레르겐은 확정 목록으로 승격하지 않는다", () => {
  const resolved = resolveIngredientAllergens(ingredient({ name: "혼합소스" }), [
    { source: "rda-menugen", allergens: ["soy"], detail: "메뉴젠 표준 재료" },
    { source: "reference-db", allergens: ["wheat"], detail: "C002 신고 원재료 사례" },
  ]);

  assert.deepEqual(resolved.allergens, ["soy"]);
  assert.deepEqual(resolved.unverifiedAllergens, ["wheat"]);
});

test("확정된 알레르겐에서 식단 제약을 다시 파생한다", () => {
  const facts: IngredientAllergenEvidence[] = [
    { source: "rda-menugen", allergens: ["pork"], detail: "메뉴젠 표준 재료 삼겹살" },
  ];
  const resolved = resolveIngredientAllergens(ingredient({ name: "삼겹살" }), facts);

  assert.ok(resolved.violates?.includes("no-pork"));
  assert.ok(resolved.violates?.includes("vegetarian"));
  assert.ok(resolved.violates?.includes("vegan"));
});

test("기존 식단 제약은 알레르겐이 바뀌어도 제거하지 않는다", () => {
  const facts: IngredientAllergenEvidence[] = [
    { source: "rda-menugen", allergens: [], detail: "메뉴젠 표준 재료 어묵" },
  ];
  const resolved = resolveIngredientAllergens(
    ingredient({ name: "직접만든어묵", violates: ["vegetarian", "vegan"] }),
    facts,
  );

  assert.ok(resolved.violates?.includes("vegetarian"));
});

test("재해석은 멱등이고, 스냅샷이 갱신되면 미확인 주장이 확정으로 승격된다", () => {
  const first = resolveIngredientAllergens(ingredient({ name: "무", allergens: ["milk"] }), [
    { source: "rda-menugen", allergens: [], detail: "등록된 알레르겐 없음" },
  ]);
  assert.deepEqual(first.unverifiedAllergens, ["milk"]);

  const second = resolveIngredientAllergens(first, [
    { source: "rda-menugen", allergens: ["milk"], detail: "갱신된 스냅샷에서 우유 확인" },
  ]);
  assert.deepEqual(second.allergens, ["milk"]);
  assert.equal(second.unverifiedAllergens, undefined);
});

test("자체 Ingredient DB와 식약처 분류어를 코드만으로 확인한다", () => {
  const soySauce = builtInReferenceFacts("진간장");
  assert.ok(soySauce.some((fact) => fact.source === "ingredient-db" && fact.allergens.includes("soy")));

  const shrimp = builtInReferenceFacts("새우");
  assert.ok(shrimp.some((fact) => fact.source === "taxonomy" && fact.allergens.includes("shrimp")));

  assert.deepEqual(builtInReferenceFacts("특제소스"), []);
});

test("재료 목록에 정규화한 이름으로 근거를 연결한다", () => {
  const resolved = resolveIngredientListAllergens(
    [ingredient({ name: "생 크림", allergens: ["peanut"] })],
    new Map([["생크림", [{ source: "rda-menugen", allergens: ["milk"], detail: "메뉴젠" } as IngredientAllergenEvidence]]]),
  );

  assert.deepEqual(resolved[0].allergens, ["milk"]);
  assert.deepEqual(resolved[0].unverifiedAllergens, ["peanut"]);
});

test("미확인 추정이 남아 있는지 알려준다", () => {
  assert.equal(hasUnverifiedAllergenEstimate([
    ingredient({ name: "생크림", allergens: ["milk"], allergenSource: "rda-menugen" }),
  ]), false);

  assert.equal(hasUnverifiedAllergenEstimate([
    ingredient({ name: "특제소스", unverifiedAllergens: ["soy"], allergenSource: "ai-estimate" }),
  ]), true);
});

test("식단 제약 파생은 알레르겐 목록만으로 결정된다", () => {
  assert.deepEqual(dietViolationsFromAllergens([]), []);
  assert.deepEqual(dietViolationsFromAllergens(["milk"]), ["vegan"]);
  assert.deepEqual([...dietViolationsFromAllergens(["beef"])].sort(), ["no-beef", "vegan", "vegetarian"]);
});
