import { normalizeReferenceName } from "@/lib/allergen-reference";
import {
  lookupStoredIngredientEvidence,
  lookupStoredMenuGenIngredients,
} from "@/lib/db/allergen-reference-repository";
import type { ReferenceAllergenFact } from "@/lib/ingredient-allergen-resolution";
import type { Allergen } from "@/lib/types";

function append(map: Map<string, ReferenceAllergenFact[]>, key: string, fact: ReferenceAllergenFact): void {
  const current = map.get(key) ?? [];
  current.push(fact);
  map.set(key, current);
}

/**
 * 재료명으로 PostgreSQL 기준 데이터를 조회해 확인 결과를 모은다.
 * DB가 없거나 스냅샷이 비어 있으면 빈 Map을 돌려주고, 호출부는 AI 추정을 유지한다.
 */
export async function fetchIngredientAllergenFacts(
  ingredientNames: string[],
): Promise<Map<string, ReferenceAllergenFact[]>> {
  const names = [...new Set(ingredientNames.map((name) => name.trim()).filter(Boolean))];
  const facts = new Map<string, ReferenceAllergenFact[]>();
  if (names.length === 0) return facts;

  const [menuGenRows, evidenceRows] = await Promise.all([
    lookupStoredMenuGenIngredients(names),
    lookupStoredIngredientEvidence(names),
  ]);

  for (const row of menuGenRows) {
    const allergenLabel = row.allergenInfo ? ` · 알레르기 정보: ${row.allergenInfo}` : "";
    append(facts, row.ingredientKey, {
      source: "rda-menugen",
      allergens: row.allergens,
      detail: row.allergens.length > 0
        ? `농진청 메뉴젠 표준 재료 ${row.nameKo}${allergenLabel}`
        : `농진청 메뉴젠 표준 재료 ${row.nameKo} · 등록된 알레르겐 없음`,
    });
  }

  const groupedEvidence = new Map<string, Map<"rda-menugen" | "mfds-c002", { allergens: Set<Allergen>; details: string[] }>>();
  for (const row of evidenceRows) {
    const key = normalizeReferenceName(row.ingredient);
    if (!key) continue;
    const bySource = groupedEvidence.get(key) ?? new Map();
    const bucket = bySource.get(row.source) ?? { allergens: new Set<Allergen>(), details: [] };
    bucket.allergens.add(row.allergen);
    if (bucket.details.length < 2) bucket.details.push(row.detail);
    bySource.set(row.source, bucket);
    groupedEvidence.set(key, bySource);
  }

  for (const [key, bySource] of groupedEvidence) {
    for (const [source, bucket] of bySource) {
      append(facts, key, {
        // C002는 가공제품 신고 사례라 재료를 단독으로 확정하지 못하는 보조 근거로 분류한다.
        source: source === "rda-menugen" ? "rda-menugen" : "reference-db",
        allergens: [...bucket.allergens],
        detail: bucket.details.join(" / "),
      });
    }
  }

  return facts;
}
