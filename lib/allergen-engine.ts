import { ALLERGEN_BY_ID, ALLERGEN_TAXONOMY, allergensMentionedIn } from "@/data/allergens";
import { DISH_KNOWLEDGE, findDishKnowledge } from "@/data/dish-knowledge";
import { INGREDIENT_DB, findIngredientKnowledge } from "@/data/ingredient-db";
import { menuGenIngredientAllergens } from "@/lib/allergen-reference";
import { lookupStoredIngredientEvidence } from "@/lib/db/allergen-reference-repository";
import { lookupC002 } from "@/lib/integrations/mfds-c002";
import { lookupMenuGen } from "@/lib/integrations/rda-menugen";
import { lookupIuisDetails } from "@/lib/integrations/who-iuis";
import type { DataModeOverride } from "@/lib/integrations/common";
import type { Allergen, AllergenAnalysis, AllergenEvidence, AllergenFinding, DataSourceStatus } from "@/lib/types";

function builtInStatus(id: "ingredient-db" | "taxonomy", name: string, count: number): DataSourceStatus {
  return { id, name, configured: true, reachable: true, healthy: true, mode: "built-in", message: `${count}개 항목 로드`, recordCount: count, checkedAt: new Date().toISOString() };
}

function addEvidence(map: Map<Allergen, AllergenEvidence[]>, allergen: Allergen, evidence: AllergenEvidence) {
  const current = map.get(allergen) ?? [];
  if (!current.some((item) => item.source === evidence.source && item.detail === evidence.detail)) current.push(evidence);
  map.set(allergen, current);
}

function scoreFinding(evidence: AllergenEvidence[]): number {
  const max = Math.max(...evidence.map((item) => item.confidence));
  const sourceCount = new Set(evidence.map((item) => item.source)).size;
  return Math.min(.98, max + Math.max(0, sourceCount - 1) * .04);
}

export async function analyzeAllergens(dishName: string, ingredients: string[], modeOverride?: DataModeOverride): Promise<AllergenAnalysis> {
  const evidenceMap = new Map<Allergen, AllergenEvidence[]>();

  for (const ingredient of ingredients) {
    for (const allergen of allergensMentionedIn(ingredient)) {
      addEvidence(evidenceMap, allergen, { source: "menu", label: "연결 메뉴 데이터", detail: `연결된 자료의 명시 재료: ${ingredient}`, confidence: .9 });
    }
    const knowledge = findIngredientKnowledge(ingredient);
    if (knowledge) for (const item of knowledge.allergens) {
      addEvidence(evidenceMap, item.id, { source: "ingredient-db", label: "자체 Ingredient DB", detail: `${knowledge.name} → ${item.note}`, confidence: item.confidence });
    }
  }

  const dishKnowledge = findDishKnowledge(dishName);
  if (dishKnowledge) for (const item of dishKnowledge.allergens) {
    addEvidence(evidenceMap, item.id, { source: "menu", label: "일반 조리법", detail: `${dishKnowledge.name}의 일반 재료: ${item.ingredient}`, confidence: item.confidence });
  }

  const c002Terms = [...new Set([...ingredients.map((item) => findIngredientKnowledge(item)?.name ?? item), dishName])].slice(0, 4);
  const [storedEvidence, menuGen, c002] = await Promise.all([
    lookupStoredIngredientEvidence(ingredients),
    lookupMenuGen(dishName, modeOverride),
    lookupC002(c002Terms, modeOverride),
  ]);

  for (const item of storedEvidence) {
    addEvidence(evidenceMap, item.allergen, {
      source: item.source,
      label: item.source === "rda-menugen" ? "DB 메뉴젠 재료 매핑" : "DB 식약처 C002 재료 매핑",
      detail: item.detail,
      confidence: item.confidence,
      observedAt: item.observedAt,
    });
  }

  for (const dish of menuGen.dishes) for (const ingredient of dish.ingredients) {
    for (const allergen of menuGenIngredientAllergens(ingredient)) {
      const quantity = ingredient.weightGrams === undefined ? "" : ` ${ingredient.weightGrams}g`;
      const allergenLabel = ingredient.allergenInfo ? ` · 알레르기 정보: ${ingredient.allergenInfo}` : "";
      addEvidence(evidenceMap, allergen, {
        source: "rda-menugen", label: "농진청 메뉴젠 음식·재료",
        detail: `${dish.name} 표준 데이터 → ${ingredient.name}${quantity}${allergenLabel}`,
        confidence: ingredient.allergenInfo ? .95 : .9,
      });
    }
  }

  for (const row of c002.rows) for (const allergen of allergensMentionedIn(row.RAWMTRL_NM)) {
    addEvidence(evidenceMap, allergen, {
      source: "mfds-c002", label: "식약처 C002 보조 사례",
      detail: `${row.PRDLST_NM} 가공제품 신고 사례 → ${row.RAWMTRL_NM}`,
      confidence: .42,
    });
  }

  const iuis = await lookupIuisDetails([...evidenceMap.keys()], modeOverride);
  const findings: AllergenFinding[] = [...evidenceMap.entries()].map<AllergenFinding>(([allergen, evidence]) => {
    const taxon = ALLERGEN_BY_ID.get(allergen)!;
    const score = scoreFinding(evidence);
    return {
      allergen,
      code: taxon.code,
      labelKo: taxon.labelKo,
      labelEn: taxon.labelEn,
      likelihood: score >= .8 ? "high" : "possible",
      score,
      evidence: evidence.sort((a, b) => b.confidence - a.confidence),
      standardDetails: iuis.details[allergen] ?? [],
    };
  }).sort((a, b) => b.score - a.score || a.code - b.code);

  return {
    dishName,
    findings,
    sources: [
      menuGen.status,
      c002.status,
      iuis.status,
      builtInStatus("ingredient-db", "자체 Ingredient DB", INGREDIENT_DB.length),
      builtInStatus("taxonomy", "식약처 공식 19종", ALLERGEN_TAXONOMY.length),
    ],
    requiresRestaurantConfirmation: true,
    generatedAt: new Date().toISOString(),
  };
}
