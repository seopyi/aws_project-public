import { dishKnowledgeId, generalDishDescription, normalizeDishName, userFacingDishDescription } from "@/lib/dish-knowledge";
import { findOfficialKFoodByKoreanName } from "@/lib/kfood-catalog";
import { boundedText, cleanLocalizedText, validLocalizedText } from "@/lib/scan/parsing";
import type { ExtractedMenuIdentity, GeneratedMenuKnowledge } from "@/lib/scan/types";
import type { AppLanguage, DishKnowledgeRecord, Ingredient, MenuCultureGuide, MenuItem } from "@/lib/types";

export const DESCRIPTION_LANGUAGES: AppLanguage[] = ["ko", "en", "ja", "zh"];

function generatedIngredients(value: GeneratedMenuKnowledge["typicalIngredients"]): Ingredient[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).map((item) => {
    const name = boundedText(item?.name, 80);
    const nameEn = boundedText(item?.nameEn, 100);
    return { name, nameEn: nameEn || name };
  }).filter((item) => item.name);
}

function generatedDescriptions(generated: GeneratedMenuKnowledge | undefined): Partial<Record<AppLanguage, string>> {
  const descriptions = Object.fromEntries(DESCRIPTION_LANGUAGES.flatMap((language) => {
    const value = boundedText(generated?.descriptions?.[language], 500);
    return value ? [[language, value]] : [];
  })) as Partial<Record<AppLanguage, string>>;
  const legacy = boundedText(generated?.description, 500);
  if (!descriptions.ko && legacy) descriptions.ko = legacy;
  return descriptions;
}

export function hasAllLocalizedDescriptions(record: DishKnowledgeRecord): boolean {
  return DESCRIPTION_LANGUAGES.every((language) => boundedText(record.localizedDescriptions?.[language], 500).length > 0);
}

function validCultureGuide(value: GeneratedMenuKnowledge["cultureGuide"]): MenuCultureGuide | undefined {
  if (!value || !validLocalizedText(value.taste) || !validLocalizedText(value.texture) || !validLocalizedText(value.similarTo) || !validLocalizedText(value.pairing)) return undefined;
  const howToEat = Array.isArray(value.howToEat) ? value.howToEat.filter(validLocalizedText).slice(0, 3).map(cleanLocalizedText) : [];
  if (howToEat.length === 0) return undefined;
  return {
    taste: cleanLocalizedText(value.taste),
    texture: cleanLocalizedText(value.texture),
    similarTo: cleanLocalizedText(value.similarTo),
    pairing: cleanLocalizedText(value.pairing),
    howToEat,
    ...(validLocalizedText(value.orderTip) ? { orderTip: cleanLocalizedText(value.orderTip) } : {}),
  };
}

export function buildKnowledgeRecord(identity: ExtractedMenuIdentity, generated: GeneratedMenuKnowledge | undefined, observedAt: string): DishKnowledgeRecord {
  const official = findOfficialKFoodByKoreanName(identity.name);
  const nameKo = official?.translations.ko.name ?? identity.name;
  const generatedNameEn = boundedText(generated?.nameEn, 120);
  const descriptions = generatedDescriptions(generated);
  const nameEn = official?.translations.en.name ?? (generatedNameEn || identity.name);
  const localizedDescriptions: Partial<Record<AppLanguage, string>> = official ? {
    ko: official.translations.ko.description,
    en: official.translations.en.description,
    ja: official.translations.ja.description,
    zh: official.translations["zh-CN"].description,
  } : descriptions;
  const description = localizedDescriptions.ko ?? generalDishDescription(nameKo);
  const cultureGuide = validCultureGuide(generated?.cultureGuide);
  return {
    id: dishKnowledgeId(nameKo),
    normalizedName: normalizeDishName(identity.name),
    normalizedAliases: [],
    nameKo,
    nameEn,
    category: identity.category ?? (boundedText(generated?.category, 60) || "메뉴"),
    description,
    localizedDescriptions,
    typicalSpiceLevel: Math.min(5, Math.max(0, Number(generated?.spiceLevel) || 0)),
    typicalIngredients: generatedIngredients(generated?.typicalIngredients),
    ...(cultureGuide ? { cultureGuide } : {}),
    source: "ai-generated",
    localizationStatus: official ? "official" : "review-needed",
    firstSeenAt: observedAt,
    lastSeenAt: observedAt,
    observationCount: 0,
  };
}

export function buildUnverifiedKnowledgeRecord(identity: ExtractedMenuIdentity, observedAt: string): DishKnowledgeRecord {
  return {
    id: dishKnowledgeId(identity.name),
    normalizedName: normalizeDishName(identity.name),
    normalizedAliases: [],
    nameKo: identity.name,
    nameEn: identity.name,
    category: identity.category ?? "메뉴",
    description: "글자 인식이 불확실해 메뉴명을 먼저 확인해 주세요. 확인 전에는 재료와 알레르기를 추정하지 않습니다.",
    typicalSpiceLevel: 0,
    typicalIngredients: [],
    source: "ai-generated",
    localizationStatus: "review-needed",
    firstSeenAt: observedAt,
    lastSeenAt: observedAt,
    observationCount: 0,
  };
}

export function trustedRecognition(identity: ExtractedMenuIdentity): boolean {
  return identity.ocrVerified !== false || Boolean(findOfficialKFoodByKoreanName(identity.name));
}

export function menuFromKnowledge(
  identity: ExtractedMenuIdentity,
  knowledge: DishKnowledgeRecord,
  observedAt: string,
  index: number,
  reused: boolean,
  enrichmentStatus: NonNullable<MenuItem["dishKnowledge"]>["enrichmentStatus"] = "ready",
): MenuItem {
  return {
    id: `scan-${Date.now()}-${index}`,
    storeId: "seoul-table",
    name: knowledge.nameKo,
    nameEn: knowledge.nameEn,
    price: identity.price,
    category: identity.category ?? knowledge.category,
    description: userFacingDishDescription(knowledge.description, knowledge.nameKo),
    ...(knowledge.localizedDescriptions ? { localizedDescriptions: structuredClone(knowledge.localizedDescriptions) } : {}),
    emoji: "🍽️",
    spiceLevel: knowledge.typicalSpiceLevel,
    ingredients: structuredClone(knowledge.typicalIngredients),
    crossContact: [],
    ...(knowledge.cultureGuide ? { cultureGuide: structuredClone(knowledge.cultureGuide) } : {}),
    dishKnowledge: { id: knowledge.id, source: knowledge.source, localizationStatus: knowledge.localizationStatus, reused, enrichmentStatus },
    provenance: {
      source: "ai-menu-scan",
      label: "현재 촬영한 메뉴판",
      dataAsOf: observedAt,
      note: "메뉴명·가격은 현재 이미지에서 읽었습니다. 설명·대표 재료·알레르기·문화 가이드는 메뉴명 기반 AI 추정이며 실제 매장 레시피가 아닙니다.",
    },
  };
}
