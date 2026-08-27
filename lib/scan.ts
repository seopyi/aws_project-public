import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { apiError } from "@/lib/api-error";
import { dishDescriptionNeedsRefresh, dishKnowledgeLookupKeys, normalizeDishName } from "@/lib/dish-knowledge";
import { enrichMenusWithFranchiseDisclosure, franchiseDemoMenus } from "@/lib/franchise-allergen-catalog";
import { fetchIngredientAllergenFacts } from "@/lib/ingredient-allergen-facts";
import { resolveIngredientListAllergens } from "@/lib/ingredient-allergen-resolution";
import type { DataModeOverride } from "@/lib/integrations/common";
import { hasClovaOcrConfiguration, recognizeMenuText, type ClovaOcrDocument } from "@/lib/integrations/clova-ocr";
import { findOfficialKFoodByKoreanName } from "@/lib/kfood-catalog";
import { createBedrockClient, extractMenuDocument, generateMissingKnowledge } from "@/lib/scan/bedrock";
import {
  buildKnowledgeRecord,
  buildUnverifiedKnowledgeRecord,
  DESCRIPTION_LANGUAGES,
  hasAllLocalizedDescriptions,
  menuFromKnowledge,
  trustedRecognition,
} from "@/lib/scan/knowledge";
import { boundedText } from "@/lib/scan/parsing";
import type { ExtractedMenuDocument, ExtractedMenuIdentity, GeneratedMenuKnowledge, MenuAnalysisResult } from "@/lib/scan/types";
import { getDishKnowledge } from "@/lib/store";
import type { AppLanguage, DishKnowledgeRecord } from "@/lib/types";

export { guardrailConfig, menuExtractionRequest, menuKnowledgeRequest } from "@/lib/scan/bedrock";
export { parseMenuDocument } from "@/lib/scan/parsing";
export type { MenuAnalysisResult } from "@/lib/scan/types";

export interface ScanDependencies {
  createBedrockClient(): BedrockRuntimeClient;
  hasClovaOcrConfiguration(): boolean;
  recognizeMenuText(file: File): Promise<ClovaOcrDocument>;
  extractMenuDocument(client: BedrockRuntimeClient, file: File, ocrDocument?: ClovaOcrDocument): Promise<ExtractedMenuDocument>;
  generateMissingKnowledge(
    client: BedrockRuntimeClient,
    identities: ExtractedMenuIdentity[],
    preferredLanguage: AppLanguage,
  ): Promise<{ generated: GeneratedMenuKnowledge[]; blocked: ExtractedMenuIdentity[] }>;
  getDishKnowledge(names: string[]): Promise<DishKnowledgeRecord[]>;
  fetchIngredientAllergenFacts: typeof fetchIngredientAllergenFacts;
}

const defaultScanDependencies: ScanDependencies = {
  createBedrockClient,
  hasClovaOcrConfiguration,
  recognizeMenuText,
  extractMenuDocument,
  generateMissingKnowledge,
  getDishKnowledge,
  fetchIngredientAllergenFacts,
};

/**
 * 메뉴 분석 파사드.
 * OCR·Bedrock 요청, 지식 조립, 기준 데이터 알레르기 해석은 내부 모듈에 두고
 * 라우트에는 기존 analyzeMenu 계약만 유지한다.
 */
export async function analyzeMenu(
  file: File | undefined,
  requestedMode: DataModeOverride,
  preferredLanguage: AppLanguage = "ko",
): Promise<MenuAnalysisResult> {
  return analyzeMenuWithDependencies(file, requestedMode, preferredLanguage, defaultScanDependencies);
}

export async function analyzeMenuWithDependencies(
  file: File | undefined,
  requestedMode: DataModeOverride,
  preferredLanguage: AppLanguage,
  dependencies: ScanDependencies,
): Promise<MenuAnalysisResult> {
  if (requestedMode === "fixture") {
    const menus = franchiseDemoMenus();
    return {
      mode: "fixture",
      scanner: "fixture",
      menus,
      restaurantHints: { nameText: "호식이두마리치킨" },
      knowledgeRecords: [],
      knowledgeStats: { reused: 0, created: 0, officialLocalizations: 0 },
    };
  }
  if (!file || file.size === 0) throw apiError("SCAN_IMAGE_REQUIRED", 400);
  if (!process.env.BEDROCK_MODEL_ID?.trim()) throw apiError("SCAN_MODEL_NOT_CONFIGURED", 503);

  const client = dependencies.createBedrockClient();
  const ocrDocument = dependencies.hasClovaOcrConfiguration() ? await dependencies.recognizeMenuText(file) : undefined;
  const extracted = await dependencies.extractMenuDocument(client, file, ocrDocument);
  const identities = extracted.menus;
  const trustedIdentities = identities.filter(trustedRecognition);
  const existing = await dependencies.getDishKnowledge(trustedIdentities.map((menu) => menu.name));
  const reusableExisting = existing.filter((record) => !dishDescriptionNeedsRefresh(record.description));
  const existingByName = new Map(reusableExisting.flatMap((record) => (
    dishKnowledgeLookupKeys(record).map((key) => [key, record] as const)
  )));
  const missingByName = new Map<string, ExtractedMenuIdentity>();
  for (const identity of trustedIdentities) {
    const key = normalizeDishName(identity.name);
    const existingRecord = existingByName.get(key);
    const official = findOfficialKFoodByKoreanName(identity.name);
    if ((!existingRecord || !hasAllLocalizedDescriptions(existingRecord)) && !official && !missingByName.has(key)) {
      missingByName.set(key, identity);
    }
  }

  const missingIdentities = [...missingByName.values()];
  const { generated, blocked } = await dependencies.generateMissingKnowledge(client, missingIdentities, preferredLanguage);
  const generatedByName = new Map(generated.map((item) => [normalizeDishName(item.name), item]));
  const blockedNames = new Set(blocked.map((identity) => normalizeDishName(identity.name)));
  if (missingIdentities.some((identity) => {
    const key = normalizeDishName(identity.name);
    if (blockedNames.has(key)) return false;
    const generatedItem = generatedByName.get(key);
    return !generatedItem
      || (!findOfficialKFoodByKoreanName(identity.name)
        && DESCRIPTION_LANGUAGES.some((language) => boundedText(generatedItem.descriptions?.[language], 500).length === 0));
  })) {
    throw apiError("SCAN_MENU_PARSE_FAILED", 502);
  }

  const observedAt = new Date().toISOString();
  const draftKnowledgeRecords = identities.map((identity) => {
    if (!trustedRecognition(identity)) return buildUnverifiedKnowledgeRecord(identity, observedAt);
    const key = normalizeDishName(identity.name);
    const existingRecord = existingByName.get(key);
    const enrichedRecord = buildKnowledgeRecord(identity, generatedByName.get(key), observedAt);
    if (!existingRecord) return enrichedRecord;
    return {
      ...existingRecord,
      ...(enrichedRecord.localizedDescriptions ? {
        localizedDescriptions: { ...existingRecord.localizedDescriptions, ...enrichedRecord.localizedDescriptions },
      } : {}),
      ...(enrichedRecord.cultureGuide ? { cultureGuide: enrichedRecord.cultureGuide } : {}),
    };
  });

  const allergenFacts = await dependencies.fetchIngredientAllergenFacts(
    draftKnowledgeRecords.flatMap((record) => record.typicalIngredients.map((ingredient) => ingredient.name)),
  );
  const resolvedKnowledgeRecords = draftKnowledgeRecords.map((record) => ({
    ...record,
    typicalIngredients: resolveIngredientListAllergens(record.typicalIngredients, allergenFacts),
  }));

  const scannedMenus = identities.map((identity, index) => {
    const key = normalizeDishName(identity.name);
    const existingRecord = existingByName.get(key);
    const status = !trustedRecognition(identity)
      ? "recognition-review"
      : blockedNames.has(key) ? "safety-review" : "ready";
    return menuFromKnowledge(identity, resolvedKnowledgeRecords[index], observedAt, index, Boolean(existingRecord), status);
  });
  const menus = enrichMenusWithFranchiseDisclosure(scannedMenus, extracted.restaurantHints);
  const knowledgeRecords = [...new Map(resolvedKnowledgeRecords.flatMap((record, index) => (
    trustedRecognition(identities[index]) && !blockedNames.has(normalizeDishName(identities[index].name))
      ? [[record.id, record] as const]
      : []
  ))).values()];

  return {
    mode: "live",
    scanner: ocrDocument ? "clova-bedrock" : "bedrock",
    menus,
    ...(extracted.restaurantHints ? { restaurantHints: extracted.restaurantHints } : {}),
    knowledgeRecords,
    knowledgeStats: {
      reused: reusableExisting.length,
      created: missingIdentities.length,
      officialLocalizations: knowledgeRecords.filter((record) => record.localizationStatus === "official").length,
    },
  };
}
