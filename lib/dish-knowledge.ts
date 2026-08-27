import { normalizeFoodText } from "@/lib/food-text";
import { translate } from "@/lib/i18n";
import type { AppLanguage, DishKnowledgeRecord, MenuItem } from "@/lib/types";

export const LEGACY_UNREVIEWED_DESCRIPTION = "메뉴판에서 처음 관찰한 음식입니다. 일반 설명은 추가 검수가 필요합니다.";

export function dishDescriptionNeedsRefresh(description: string): boolean {
  const value = description.trim();
  return value.length === 0
    || value === LEGACY_UNREVIEWED_DESCRIPTION
    || value.includes("메뉴명 기반 일반 참고 정보예요. 실제 재료와 조리법은 매장마다 다를 수 있어요.");
}

export function generalDishDescription(name: string): string {
  const dishName = name.trim() || "이 메뉴";
  return `${dishName}에 대한 메뉴명 기반 일반 참고 정보예요. 실제 재료와 조리법은 매장마다 다를 수 있어요.`;
}

export function userFacingDishDescription(description: string, name: string): string {
  return dishDescriptionNeedsRefresh(description) ? generalDishDescription(name) : description;
}

/** 검수 전 일반 문구만 사용자의 언어로 바꾸고, 검수된 설명 원문은 그대로 보여 준다. */
export function localizedDishDescription(menu: Pick<MenuItem, "name" | "description" | "localizedDescriptions">, language: AppLanguage): string {
  const localized = menu.localizedDescriptions?.[language]?.trim();
  if (localized) return localized;
  if (language === "ko" && !dishDescriptionNeedsRefresh(menu.description)) return menu.description;
  const dishName = menu.name.trim();
  if (language === "ko" || !dishName) return generalDishDescription(menu.name);
  return translate(language, "results.description.general", { name: dishName });
}

/** 음식 지식 레코드의 조회 키다. `dishKnowledgeId`가 이 값을 DB id로 굳히므로 규칙을 바꾸면 기존 키가 어긋난다. */
export function normalizeDishName(value: string): string {
  return normalizeFoodText(value);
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
    ...(menu.localizedDescriptions ? { localizedDescriptions: structuredClone(menu.localizedDescriptions) } : {}),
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
  const replacesLegacyAiDescription = existing.source === "ai-generated"
    && dishDescriptionNeedsRefresh(existing.description)
    && !dishDescriptionNeedsRefresh(incoming.description);
  return {
    ...existing,
    ...(incoming.localizedDescriptions ? {
      localizedDescriptions: { ...existing.localizedDescriptions, ...incoming.localizedDescriptions },
    } : {}),
    ...(replacesLegacyAiDescription ? {
      nameEn: incoming.nameEn,
      category: incoming.category,
      description: incoming.description,
      typicalSpiceLevel: incoming.typicalSpiceLevel,
      typicalIngredients: structuredClone(incoming.typicalIngredients),
      ...(incoming.cultureGuide ? { cultureGuide: structuredClone(incoming.cultureGuide) } : {}),
      localizationStatus: incoming.localizationStatus,
    } : {}),
    ...(incomingHasOfficialLocalization ? {
      nameEn: incoming.nameEn,
      description: incoming.description,
      localizationStatus: "official" as const,
    } : {}),
    lastSeenAt: observedAt,
    observationCount: existing.observationCount + 1,
  };
}
