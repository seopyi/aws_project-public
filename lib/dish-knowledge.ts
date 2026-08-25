import type { DishKnowledgeRecord, MenuItem } from "@/lib/types";

export function normalizeDishName(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function dishKnowledgeId(nameKo: string): string {
  return `dish-${encodeURIComponent(normalizeDishName(nameKo)).slice(0, 180)}`;
}

export function dishKnowledgeLookupKeys(record: DishKnowledgeRecord): string[] {
  return [...new Set([record.normalizedName, ...record.normalizedAliases].filter(Boolean))];
}

export function curatedDishKnowledge(menu: MenuItem, observedAt: string): DishKnowledgeRecord {
  return {
    id: dishKnowledgeId(menu.name),
    normalizedName: normalizeDishName(menu.name),
    normalizedAliases: [],
    nameKo: menu.name,
    nameEn: menu.nameEn,
    category: menu.category,
    description: menu.description,
    typicalSpiceLevel: menu.spiceLevel,
    typicalIngredients: structuredClone(menu.ingredients),
    ...(menu.cultureGuide ? { cultureGuide: structuredClone(menu.cultureGuide) } : {}),
    source: "curated",
    localizationStatus: "official",
    firstSeenAt: observedAt,
    lastSeenAt: observedAt,
    observationCount: 0,
  };
}

/** 기존 검수 지식은 보존하고 공식 번역 상태와 관찰 횟수만 안전하게 승격한다. */
export function mergeDishKnowledge(existing: DishKnowledgeRecord, incoming: DishKnowledgeRecord, observedAt: string): DishKnowledgeRecord {
  const incomingHasOfficialLocalization = incoming.localizationStatus === "official" && existing.localizationStatus !== "official";
  return {
    ...existing,
    ...(incomingHasOfficialLocalization ? {
      nameEn: incoming.nameEn,
      description: incoming.description,
      localizationStatus: "official" as const,
    } : {}),
    lastSeenAt: observedAt,
    observationCount: existing.observationCount + 1,
  };
}
