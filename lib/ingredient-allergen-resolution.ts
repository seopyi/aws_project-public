import { allergensMentionedIn } from "@/data/allergens";
import { findIngredientKnowledge } from "@/data/ingredient-db";
import { normalizeReferenceName } from "@/lib/allergen-reference";
import type { Allergen, Diet, Ingredient, IngredientAllergenSource } from "@/lib/types";

/**
 * 재료 하나에 대한 기준 데이터 확인 결과다.
 * AI 추정과 명확히 구분하기 위해 어떤 자료가 무엇을 근거로 말했는지 함께 남긴다.
 */
export interface ReferenceAllergenFact {
  source: IngredientAllergenSource;
  allergens: Allergen[];
  detail: string;
}

/**
 * AI 추정을 대체할 자격이 있는 자료다.
 * 식약처 C002는 가공제품 신고 사례라 단독으로 재료를 확정하지 못하므로 여기 들어가지 않는다.
 */
const AUTHORITATIVE_SOURCES = new Set<IngredientAllergenSource>([
  "rda-menugen",
  "ingredient-db",
  "taxonomy",
]);

/** 화면과 근거 목록에서 무엇을 대표 출처로 보여줄지 정하는 순서다. */
const SOURCE_PRIORITY: IngredientAllergenSource[] = [
  "rda-menugen",
  "ingredient-db",
  "taxonomy",
  "reference-db",
  "ai-estimate",
];

const MEAT_OR_SEAFOOD: Allergen[] = [
  "pork", "beef", "chicken", "mackerel", "crab", "shrimp", "squid", "shellfish",
];

/** 알레르겐 목록에서 결정론적으로 파생되는 식단 제약이다. */
export function dietViolationsFromAllergens(allergens: Allergen[]): Diet[] {
  const violates = new Set<Diet>();
  for (const allergen of allergens) {
    if (MEAT_OR_SEAFOOD.includes(allergen)) {
      violates.add("vegetarian");
      violates.add("vegan");
    }
    if (allergen === "egg" || allergen === "milk") violates.add("vegan");
    if (allergen === "pork") violates.add("no-pork");
    if (allergen === "beef") violates.add("no-beef");
  }
  return [...violates];
}

/**
 * 코드에 내장된 기준 데이터만으로 재료를 확인한다.
 * PostgreSQL이 없거나 스냅샷이 비어 있어도 이 경로는 항상 동작한다.
 */
export function builtInReferenceFacts(ingredientName: string): ReferenceAllergenFact[] {
  const facts: ReferenceAllergenFact[] = [];

  const knowledge = findIngredientKnowledge(ingredientName);
  if (knowledge) {
    facts.push({
      source: "ingredient-db",
      allergens: [...new Set(knowledge.allergens.map((item) => item.id))],
      detail: `자체 Ingredient DB · ${knowledge.name}: ${knowledge.allergens.map((item) => item.note).join(" ")}`.trim(),
    });
  }

  const mentioned = allergensMentionedIn(ingredientName);
  if (mentioned.length > 0) {
    facts.push({
      source: "taxonomy",
      allergens: mentioned,
      detail: `식약처 19종 분류어를 재료명에서 확인 · ${ingredientName}`,
    });
  }

  return facts;
}

function representativeSource(facts: ReferenceAllergenFact[]): ReferenceAllergenFact {
  const ranked = [...facts].sort(
    (a, b) => SOURCE_PRIORITY.indexOf(a.source) - SOURCE_PRIORITY.indexOf(b.source),
  );
  return ranked[0];
}

/**
 * 기준 데이터 우선 대체 규칙을 적용한다.
 *
 * - 확정 자료가 이 재료를 알면 알레르겐 목록을 그 자료로 **대체**한다.
 * - 이때 AI만 주장했던 알레르겐은 버리지 않고 `unverifiedAllergens`로 남긴다.
 *   판정에서 `avoid`가 아니라 `ask`를 만드는 데만 쓰기 위해서다.
 * - 확정 자료가 이 재료를 모르면 AI 추정을 유지하되 `ai-estimate`로 표시한다.
 * - 식단 제약(`violates`)은 기존 값을 지우지 않고 새 알레르겐에서 파생된 값을 합친다.
 */
export function resolveIngredientAllergens(
  ingredient: Ingredient,
  databaseFacts: ReferenceAllergenFact[] = [],
): Ingredient {
  const facts = [...databaseFacts, ...builtInReferenceFacts(ingredient.name)];
  // 이전에 미확인으로 남겨둔 주장도 다시 후보에 넣는다.
  // 그래야 나중에 스냅샷이 갱신됐을 때 같은 재료가 확인 상태로 승격된다.
  const claimed = [...new Set([...(ingredient.allergens ?? []), ...(ingredient.unverifiedAllergens ?? [])])];
  const authoritative = facts.filter((fact) => AUTHORITATIVE_SOURCES.has(fact.source));

  if (authoritative.length === 0) {
    // 기준 데이터가 모르는 재료다. C002 같은 보조 사례는 경고를 늘리는 방향으로만 합친다.
    const supporting = facts.flatMap((fact) => fact.allergens);
    const allergens = [...new Set([...claimed, ...supporting])];
    const { unverifiedAllergens: _previous, ...rest } = ingredient;
    return {
      ...rest,
      ...(allergens.length > 0 ? { allergens } : {}),
      allergenSource: "ai-estimate",
      allergenSourceDetail: "기준 데이터에 없는 재료라 AI 추정을 유지했어요. 매장 확인이 필요합니다.",
      ...dietFields(ingredient, allergens),
    };
  }

  const verified = [...new Set(facts.flatMap((fact) => fact.allergens))];
  const unverified = claimed.filter((allergen) => !verified.includes(allergen));
  const representative = representativeSource(authoritative);
  const { unverifiedAllergens: _previous, ...rest } = ingredient;

  return {
    ...rest,
    allergens: verified,
    allergenSource: representative.source,
    allergenSourceDetail: representative.detail,
    ...(unverified.length > 0 ? { unverifiedAllergens: unverified } : {}),
    ...dietFields(ingredient, verified),
  };
}

function dietFields(ingredient: Ingredient, allergens: Allergen[]): Pick<Ingredient, "violates"> {
  const violates = [...new Set([...(ingredient.violates ?? []), ...dietViolationsFromAllergens(allergens)])];
  return violates.length > 0 ? { violates } : {};
}

/** 재료 목록 전체에 규칙을 적용한다. `factsByIngredient`의 키는 정규화한 재료명이다. */
export function resolveIngredientListAllergens(
  ingredients: Ingredient[],
  factsByIngredient: ReadonlyMap<string, ReferenceAllergenFact[]> = new Map(),
): Ingredient[] {
  return ingredients.map((ingredient) => resolveIngredientAllergens(
    ingredient,
    factsByIngredient.get(normalizeReferenceName(ingredient.name)) ?? [],
  ));
}

/** 재료 목록 중 하나라도 기준 데이터로 확정되지 않았는지 알려준다. */
export function hasUnverifiedAllergenEstimate(ingredients: Ingredient[]): boolean {
  return ingredients.some((ingredient) => ingredient.allergenSource === "ai-estimate"
    || (ingredient.unverifiedAllergens?.length ?? 0) > 0);
}
