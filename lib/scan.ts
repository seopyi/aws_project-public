import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { apiError } from "@/lib/api-error";
import { dishKnowledgeId, dishKnowledgeLookupKeys, normalizeDishName } from "@/lib/dish-knowledge";
import type { DataModeOverride } from "@/lib/integrations/common";
import { findOfficialKFoodByKoreanName } from "@/lib/kfood-catalog";
import { getDishKnowledge } from "@/lib/store";
import { enrichMenusWithFranchiseDisclosure, franchiseDemoMenus } from "@/lib/franchise-allergen-catalog";
import { compactOcrDocument, hasClovaOcrConfiguration, recognizeMenuText, type ClovaOcrDocument } from "@/lib/integrations/clova-ocr";
import { fetchIngredientAllergenFacts } from "@/lib/ingredient-allergen-facts";
import { dietViolationsFromAllergens, resolveIngredientListAllergens } from "@/lib/ingredient-allergen-resolution";
import type { Allergen, DishKnowledgeRecord, Ingredient, LocalizedText, MenuCultureGuide, MenuItem, ScanRestaurantHints } from "@/lib/types";

type ExtractedMenuIdentity = {
  name: string;
  price: number;
  category?: string;
  ocrConfidence?: number;
  ocrVerified?: boolean;
};

type ExtractedMenuDocument = {
  menus: ExtractedMenuIdentity[];
  restaurantHints?: ScanRestaurantHints;
};

type GeneratedMenuKnowledge = {
  name: string;
  nameEn?: string;
  description?: string;
  category?: string;
  spiceLevel?: number;
  typicalIngredients?: Array<{
    name?: string;
    nameEn?: string;
    allergens?: string[];
  }>;
  cultureGuide?: Partial<{
    taste: LocalizedText;
    texture: LocalizedText;
    similarTo: LocalizedText;
    howToEat: LocalizedText[];
    pairing: LocalizedText;
    orderTip: LocalizedText;
  }>;
};

const SUPPORTED_ALLERGENS = new Set<Allergen>([
  "egg", "milk", "buckwheat", "peanut", "soy", "wheat", "mackerel", "crab", "shrimp",
  "pork", "peach", "tomato", "sulfites", "walnut", "chicken", "beef", "squid", "shellfish", "pine-nut",
]);

function generatedIngredients(value: GeneratedMenuKnowledge["typicalIngredients"]): Ingredient[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).map((item) => {
    const name = text(item?.name, 80);
    const nameEn = text(item?.nameEn, 100);
    const allergens = Array.isArray(item?.allergens)
      ? [...new Set(item.allergens.filter((allergen): allergen is Allergen => SUPPORTED_ALLERGENS.has(allergen as Allergen)))]
      : [];
    const violates = dietViolationsFromAllergens(allergens);
    return {
      name,
      nameEn: nameEn || name,
      ...(allergens.length > 0 ? { allergens } : {}),
      ...(violates.length > 0 ? { violates } : {}),
    };
  }).filter((item) => item.name);
}

export interface MenuAnalysisResult {
  mode: "fixture" | "live";
  scanner: "fixture" | "bedrock" | "clova-bedrock";
  menus: MenuItem[];
  restaurantHints?: ScanRestaurantHints;
  knowledgeRecords: DishKnowledgeRecord[];
  knowledgeStats: { reused: number; created: number; officialLocalizations: number };
}

const MAX_ON_DEMAND_MENUS = 3;

function text(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function validLocalizedText(value: unknown): value is LocalizedText {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<LocalizedText>;
  return text(candidate.ko, 300).length > 0 && text(candidate.en, 300).length > 0;
}

function cleanLocalizedText(value: LocalizedText): LocalizedText {
  return { ko: text(value.ko, 300), en: text(value.en, 300) };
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

function imageFormat(type: string): "png" | "jpeg" | "webp" | "gif" {
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  return "jpeg";
}

function unwrapJson(textValue: string): unknown {
  const normalized = textValue.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  return JSON.parse(normalized) as unknown;
}

function menuArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { menus?: unknown[] }).menus)) return (value as { menus: unknown[] }).menus;
  throw apiError("SCAN_MENU_PARSE_FAILED", 502);
}

function normalizedEvidenceText(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function parseMenuDocument(textValue: string, ocrDocument?: ClovaOcrDocument): ExtractedMenuDocument {
  const parsed = unwrapJson(textValue);
  const menus = menuArray(parsed).slice(0, 30).map((value) => {
    const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const name = text(item.name, 100);
    if (!name) throw apiError("SCAN_MENU_PARSE_FAILED", 502);
    const sourceIndexes = Array.isArray(item.sourceFieldIndexes)
      ? [...new Set(item.sourceFieldIndexes.map(Number).filter(Number.isInteger))]
      : [];
    const evidence = ocrDocument?.fields.filter((field) => sourceIndexes.includes(field.index)) ?? [];
    const evidenceText = normalizedEvidenceText(evidence.map((field) => field.text).join(""));
    const normalizedName = normalizedEvidenceText(name);
    const evidenceDigits = evidence.map((field) => field.text).join("").replace(/\D/g, "");
    const price = Math.max(0, Number(item.price) || 0);
    const priceVerified = price > 0 && evidenceDigits.includes(String(price));
    const ocrConfidence = evidence.length > 0
      ? evidence.reduce((sum, field) => sum + field.confidence, 0) / evidence.length
      : 0;
    const ocrVerified = !ocrDocument || (
      evidence.length > 0
      && ocrConfidence >= 0.8
      && normalizedName.length > 0
      && evidenceText.includes(normalizedName)
      && priceVerified
    );
    return {
      name,
      price,
      ...(text(item.category, 60) ? { category: text(item.category, 60) } : {}),
      ...(ocrDocument ? { ocrConfidence, ocrVerified } : {}),
    };
  });
  const restaurant = parsed && typeof parsed === "object"
    ? (parsed as { restaurant?: Record<string, unknown> }).restaurant
    : undefined;
  const nameText = text(restaurant?.nameText, 120);
  const phoneText = text(restaurant?.phoneText, 40);
  const addressText = text(restaurant?.addressText, 200);
  const restaurantHints = nameText || phoneText || addressText ? {
    ...(nameText ? { nameText } : {}),
    ...(phoneText ? { phoneText } : {}),
    ...(addressText ? { addressText } : {}),
  } : undefined;
  return { menus, ...(restaurantHints ? { restaurantHints } : {}) };
}

function parseGeneratedKnowledge(textValue: string): GeneratedMenuKnowledge[] {
  return menuArray(unwrapJson(textValue)).slice(0, 30).map((value) => {
    const item = value && typeof value === "object" ? value as GeneratedMenuKnowledge : { name: "" };
    return { ...item, name: text(item.name, 100) };
  }).filter((item) => item.name);
}

/**
 * 안전 판정은 lib/judge.ts 규칙 엔진이 하고 Bedrock은 관여하지 않는다.
 * Guardrail은 그 경계를 모델 레벨에서 한 번 더 강제한다. 설정이 없으면 붙이지 않는다.
 */
export function guardrailConfig(): { guardrailIdentifier: string; guardrailVersion: string } | undefined {
  const guardrailIdentifier = process.env.BEDROCK_GUARDRAIL_ID?.trim();
  const guardrailVersion = process.env.BEDROCK_GUARDRAIL_VERSION?.trim();
  if (!guardrailIdentifier || !guardrailVersion) return undefined;
  return { guardrailIdentifier, guardrailVersion };
}

async function responseText(client: BedrockRuntimeClient, command: ConverseCommand): Promise<string> {
  const response = await client.send(command);
  if (response.stopReason === "guardrail_intervened") {
    throw apiError("SCAN_MODEL_BLOCKED", 502);
  }
  const result = response.output?.message?.content?.find((item) => "text" in item)?.text;
  if (!result) throw apiError("SCAN_MODEL_NO_OUTPUT", 502);
  if (response.stopReason === "max_tokens") {
    throw apiError("SCAN_MODEL_MAX_TOKENS", 502);
  }
  return result;
}

function bedrockClient(): BedrockRuntimeClient {
  const bearerToken = process.env.AWS_BEARER_TOKEN_BEDROCK?.trim();
  return new BedrockRuntimeClient({
    region: process.env.AWS_REGION ?? "ap-northeast-2",
    ...(bearerToken ? {
      token: { token: bearerToken },
      authSchemePreference: ["httpBearerAuth"],
    } : {}),
  });
}

async function extractMenuDocument(client: BedrockRuntimeClient, file: File, ocrDocument?: ClovaOcrDocument): Promise<ExtractedMenuDocument> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ocrPrompt = ocrDocument
    ? `CLOVA OCR이 추출한 글자·위치·신뢰도는 다음과 같습니다. 각 메뉴에는 메뉴명과 가격 양쪽에 사용한 모든 OCR 번호를 sourceFieldIndexes로 반드시 넣으세요. OCR에 없는 글자나 가격을 교정하거나 추측하지 마세요.\n${compactOcrDocument(ocrDocument)}\n`
    : "";
  const guardrail = guardrailConfig();
  const result = await responseText(client, new ConverseCommand({
    modelId: process.env.BEDROCK_MODEL_ID,
    ...(guardrail ? { guardrailConfig: guardrail } : {}),
    inferenceConfig: { temperature: 0, maxTokens: 1400 },
    messages: [{
      role: "user",
      content: [
        { image: { format: imageFormat(file.type), source: { bytes } } },
        { text: `${ocrPrompt}이 한국 음식점 메뉴판에서 실제로 보이는 매장 단서와 메뉴명·가격·분류만 JSON으로 반환하세요. OCR 글자를 자연스러운 단어로 추측하거나 교정하지 말고 원문 그대로 사용하세요. 이미지의 배치로 같은 행의 메뉴명과 가격을 연결하세요. 불명확한 메뉴는 추측해 포함하지 마세요. 설명이나 재료를 만들지 말고 JSON 외의 문장은 쓰지 마세요. 스키마: {"restaurant":{"nameText":"보이는 상호","phoneText":"보이는 전화번호","addressText":"보이는 주소"},"menus":[{"name":"OCR 원문 메뉴명","price":9000,"category":"보이는 분류","sourceFieldIndexes":[12,13]}]}` },
      ],
    }],
  }));
  return parseMenuDocument(result, ocrDocument);
}

async function generateMissingKnowledgeBatch(client: BedrockRuntimeClient, identities: ExtractedMenuIdentity[]): Promise<GeneratedMenuKnowledge[]> {
  const targets = identities.map(({ name, category }) => ({ name, category: category ?? "메뉴" }));
  const guardrail = guardrailConfig();
  const result = await responseText(client, new ConverseCommand({
    modelId: process.env.BEDROCK_MODEL_ID,
    ...(guardrail ? { guardrailConfig: guardrail } : {}),
    inferenceConfig: { temperature: 0, maxTokens: 4000 },
    messages: [{
      role: "user",
      content: [{
        text: `다음 메뉴명의 일반적인 음식 참고 정보를 생성합니다: ${JSON.stringify(targets)}. JSON만 반환하세요.

안전 경계:
- 사진 속 특정 매장이 실제로 쓰는 재료·조리법·맛·양·원산지·제공 방식을 보았거나 확인한 것처럼 쓰지 마세요.
- 메뉴명만으로 확정할 수 없는 사실은 만들지 마세요. 널리 알려진 일반 특성만 조건형 표현(보통, 흔히, ~할 수 있음)으로 작성하세요.
- description은 음식 종류를 이해하기 위한 짧은 일반 설명만 작성하고 특정 재료가 반드시 들어간다고 단정하지 마세요.
- taste, texture, howToEat, pairing, orderTip도 일반적인 경향이나 선택 가능한 팁으로만 작성하세요. 특정 식당의 실제 제공 방식처럼 표현하지 마세요.
- similarTo는 추천 메뉴가 아니라 이해를 돕는 음식 유형 비교입니다. 우열·동일함·정확한 맛을 단정하지 마세요.
- 메뉴명이 모호하거나 충분히 아는 음식이 아니면 해당 설명은 빈 문자열, 재료·먹는 법은 빈 배열로 두세요. 그럴듯한 내용을 지어내지 마세요.
- typicalIngredients에는 이 음식에 흔히 쓰일 수 있는 대표 재료만 넣고, allergens에는 해당 재료에서 직접 유래하는 식약처 알레르겐 ID만 고르세요. 허용 ID: egg,milk,buckwheat,peanut,soy,wheat,mackerel,crab,shrimp,pork,peach,tomato,sulfites,walnut,chicken,beef,squid,shellfish,pine-nut. 불확실한 알레르겐은 넣지 마세요.

스키마: {"menus":[{"name":"입력과 같은 메뉴명","nameEn":"English name","category":"분류","description":"일반적인 음식 설명","spiceLevel":0,"typicalIngredients":[{"name":"대표 재료","nameEn":"ingredient","allergens":["milk"]}],"cultureGuide":{"taste":{"ko":"일반적인 맛 경향","en":"typical taste tendency"},"texture":{"ko":"일반적인 식감 경향","en":"typical texture tendency"},"similarTo":{"ko":"이해를 돕는 음식 유형 비교","en":"a broad food-type comparison"},"howToEat":[{"ko":"선택 가능한 일반적 먹는 팁","en":"an optional general eating tip"}],"pairing":{"ko":"흔한 곁들임 예시","en":"a common pairing example"},"orderTip":{"ko":"확인을 권하는 일반 주문 팁","en":"a general ordering tip that encourages confirmation"}}}]}. 모든 출력은 메뉴명 기반의 일반 참고 정보이며 실제 매장 정보나 안전 보장이 아닙니다.`,
      }],
    }],
  }));
  return parseGeneratedKnowledge(result);
}

async function generateMissingKnowledge(client: BedrockRuntimeClient, identities: ExtractedMenuIdentity[]): Promise<GeneratedMenuKnowledge[]> {
  const generated: GeneratedMenuKnowledge[] = [];
  for (let index = 0; index < identities.length; index += 5) {
    generated.push(...await generateMissingKnowledgeBatch(client, identities.slice(index, index + 5)));
  }
  return generated;
}

function buildKnowledgeRecord(identity: ExtractedMenuIdentity, generated: GeneratedMenuKnowledge | undefined, observedAt: string): DishKnowledgeRecord {
  const official = findOfficialKFoodByKoreanName(identity.name);
  const nameKo = official?.translations.ko.name ?? identity.name;
  const generatedNameEn = text(generated?.nameEn, 120);
  const generatedDescription = text(generated?.description, 500);
  const nameEn = official?.translations.en.name ?? (generatedNameEn || identity.name);
  const description = official?.translations.ko.description ?? (generatedDescription || "메뉴판에서 처음 관찰한 음식입니다. 일반 설명은 추가 검수가 필요합니다.");
  const cultureGuide = validCultureGuide(generated?.cultureGuide);
  return {
    id: dishKnowledgeId(nameKo),
    normalizedName: normalizeDishName(identity.name),
    normalizedAliases: [],
    nameKo,
    nameEn,
    category: identity.category ?? (text(generated?.category, 60) || "메뉴"),
    description,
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

function buildUnverifiedKnowledgeRecord(identity: ExtractedMenuIdentity, observedAt: string): DishKnowledgeRecord {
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

function trustedRecognition(identity: ExtractedMenuIdentity): boolean {
  return identity.ocrVerified !== false || Boolean(findOfficialKFoodByKoreanName(identity.name));
}

function menuFromKnowledge(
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
    description: knowledge.description,
    emoji: "🍽️",
    spiceLevel: knowledge.typicalSpiceLevel,
    // AI가 만든 대표 재료이며 특정 매장의 실제 레시피가 아니다.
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

export async function analyzeMenu(file: File | undefined, requestedMode: DataModeOverride): Promise<MenuAnalysisResult> {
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

  const client = bedrockClient();
  const ocrDocument = hasClovaOcrConfiguration() ? await recognizeMenuText(file) : undefined;
  const extracted = await extractMenuDocument(client, file, ocrDocument);
  const identities = extracted.menus;
  const trustedIdentities = identities.filter(trustedRecognition);
  const existing = await getDishKnowledge(trustedIdentities.map((menu) => menu.name));
  const existingByName = new Map(existing.flatMap((record) => (
    dishKnowledgeLookupKeys(record).map((key) => [key, record] as const)
  )));
  const observedAt = new Date().toISOString();
  const draftKnowledgeRecords = identities.map((identity) => {
    if (!trustedRecognition(identity)) return buildUnverifiedKnowledgeRecord(identity, observedAt);
    const key = normalizeDishName(identity.name);
    return existingByName.get(key) ?? buildKnowledgeRecord(identity, undefined, observedAt);
  });

  // 알레르겐은 AI 출력을 그대로 쓰지 않는다.
  // 기준 데이터가 재료를 알면 그 값으로 대체하고, 모르는 재료만 AI 추정으로 남긴다.
  const allergenFacts = await fetchIngredientAllergenFacts(
    draftKnowledgeRecords.flatMap((record) => record.typicalIngredients.map((ingredient) => ingredient.name)),
  );
  const resolvedKnowledgeRecords = draftKnowledgeRecords.map((record) => ({
    ...record,
    typicalIngredients: resolveIngredientListAllergens(record.typicalIngredients, allergenFacts),
  }));

  const scannedMenus = identities.map((identity, index) => {
    const existingRecord = existingByName.get(normalizeDishName(identity.name));
    const status = !trustedRecognition(identity)
      ? "recognition-review"
      : existingRecord && existingRecord.typicalIngredients.length > 0 ? "ready" : "available";
    return menuFromKnowledge(identity, resolvedKnowledgeRecords[index], observedAt, index, Boolean(existingRecord), status);
  });
  const menus = enrichMenusWithFranchiseDisclosure(scannedMenus, extracted.restaurantHints);
  // 1차 인식에서는 새 AI 지식을 만들지 않는다. 기존 지식만 저장·재사용하고,
  // 새 메뉴는 사용자가 고른 경우에만 enrichSelectedMenus에서 한 번에 생성한다.
  const knowledgeRecords = resolvedKnowledgeRecords.filter((_, index) => (
    trustedRecognition(identities[index])
    && existingByName.has(normalizeDishName(identities[index].name))
  ));

  return {
    mode: "live",
    scanner: ocrDocument ? "clova-bedrock" : "bedrock",
    menus,
    ...(extracted.restaurantHints ? { restaurantHints: extracted.restaurantHints } : {}),
    knowledgeRecords,
    knowledgeStats: {
      reused: existing.length,
      created: 0,
      officialLocalizations: knowledgeRecords.filter((record) => record.localizationStatus === "official").length,
    },
  };
}

export async function enrichSelectedMenus(
  menus: MenuItem[],
  selectedMenuIds: string[],
): Promise<{ menus: MenuItem[]; knowledgeRecords: DishKnowledgeRecord[] }> {
  const uniqueIds = [...new Set(selectedMenuIds)];
  if (uniqueIds.length === 0 || uniqueIds.length > MAX_ON_DEMAND_MENUS) {
    throw apiError("SCAN_ENRICH_SELECTION_INVALID", 400);
  }
  if (!process.env.BEDROCK_MODEL_ID?.trim()) throw apiError("SCAN_MODEL_NOT_CONFIGURED", 503);

  const selected = menus.filter((menu) => uniqueIds.includes(menu.id));
  if (selected.length !== uniqueIds.length || selected.some((menu) => menu.dishKnowledge?.enrichmentStatus !== "available")) {
    throw apiError("SCAN_ENRICH_SELECTION_INVALID", 400);
  }

  const identities = selected.map((menu) => ({ name: menu.name, price: menu.price, category: menu.category }));
  const generated = await generateMissingKnowledgeBatch(bedrockClient(), identities);
  const generatedByName = new Map(generated.map((item) => [normalizeDishName(item.name), item]));
  if (identities.some((identity) => !generatedByName.has(normalizeDishName(identity.name)))) {
    throw apiError("SCAN_MENU_PARSE_FAILED", 502);
  }
  const observedAt = new Date().toISOString();
  const draftRecords = identities.map((identity) => (
    buildKnowledgeRecord(identity, generatedByName.get(normalizeDishName(identity.name)), observedAt)
  ));
  const allergenFacts = await fetchIngredientAllergenFacts(
    draftRecords.flatMap((record) => record.typicalIngredients.map((ingredient) => ingredient.name)),
  );
  const knowledgeRecords = draftRecords.map((record) => ({
    ...record,
    typicalIngredients: resolveIngredientListAllergens(record.typicalIngredients, allergenFacts),
  }));
  const selectedIndexById = new Map(selected.map((menu, index) => [menu.id, index]));
  const enrichedMenus = menus.map((menu) => {
    const selectedIndex = selectedIndexById.get(menu.id);
    if (selectedIndex === undefined) return menu;
    const knowledge = knowledgeRecords[selectedIndex];
    return {
      ...menu,
      name: knowledge.nameKo,
      nameEn: knowledge.nameEn,
      category: knowledge.category,
      description: knowledge.description,
      spiceLevel: knowledge.typicalSpiceLevel,
      ingredients: structuredClone(knowledge.typicalIngredients),
      ...(knowledge.cultureGuide ? { cultureGuide: structuredClone(knowledge.cultureGuide) } : {}),
      dishKnowledge: {
        id: knowledge.id,
        source: knowledge.source,
        localizationStatus: knowledge.localizationStatus,
        reused: false,
        enrichmentStatus: "ready" as const,
      },
    };
  });
  return { menus: enrichedMenus, knowledgeRecords };
}
