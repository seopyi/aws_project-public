import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { dishKnowledgeId, dishKnowledgeLookupKeys, normalizeDishName } from "@/lib/dish-knowledge";
import type { DataModeOverride } from "@/lib/integrations/common";
import { findOfficialKFoodByKoreanName } from "@/lib/kfood-catalog";
import { getDishKnowledge } from "@/lib/store";
import { enrichMenusWithFranchiseDisclosure, franchiseDemoMenus } from "@/lib/franchise-allergen-catalog";
import type { Allergen, DishKnowledgeRecord, Ingredient, LocalizedText, MenuCultureGuide, MenuItem, ScanRestaurantHints } from "@/lib/types";

type ExtractedMenuIdentity = {
  name: string;
  price: number;
  category?: string;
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
    const violates = new Set<"vegetarian" | "vegan" | "no-pork" | "no-beef">();
    for (const allergen of allergens) {
      if (["pork", "beef", "chicken", "mackerel", "crab", "shrimp", "squid", "shellfish"].includes(allergen)) {
        violates.add("vegetarian");
        violates.add("vegan");
      }
      if (allergen === "egg" || allergen === "milk") violates.add("vegan");
      if (allergen === "pork") violates.add("no-pork");
      if (allergen === "beef") violates.add("no-beef");
    }
    return {
      name,
      nameEn: nameEn || name,
      ...(allergens.length > 0 ? { allergens } : {}),
      ...(violates.size > 0 ? { violates: [...violates] } : {}),
    };
  }).filter((item) => item.name);
}

export interface MenuAnalysisResult {
  mode: "fixture" | "live";
  scanner: "fixture" | "bedrock";
  menus: MenuItem[];
  restaurantHints?: ScanRestaurantHints;
  knowledgeRecords: DishKnowledgeRecord[];
  knowledgeStats: { reused: number; created: number; officialLocalizations: number };
}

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
  throw new Error("Bedrock 응답에 메뉴가 없습니다.");
}

export function parseMenuDocument(textValue: string): ExtractedMenuDocument {
  const parsed = unwrapJson(textValue);
  const menus = menuArray(parsed).slice(0, 30).map((value) => {
    const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const name = text(item.name, 100);
    if (!name) throw new Error("Bedrock 메뉴명 응답이 올바르지 않습니다.");
    return {
      name,
      price: Math.max(0, Number(item.price) || 0),
      ...(text(item.category, 60) ? { category: text(item.category, 60) } : {}),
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

async function responseText(client: BedrockRuntimeClient, command: ConverseCommand): Promise<string> {
  const response = await client.send(command);
  const result = response.output?.message?.content?.find((item) => "text" in item)?.text;
  if (!result) throw new Error("Bedrock에서 읽을 수 있는 응답을 받지 못했습니다.");
  if (response.stopReason === "max_tokens") {
    throw new Error("Bedrock 응답이 길이 제한에 도달했습니다. 메뉴 수를 줄여 다시 시도해 주세요.");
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

async function extractMenuDocument(client: BedrockRuntimeClient, file: File): Promise<ExtractedMenuDocument> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await responseText(client, new ConverseCommand({
    modelId: process.env.BEDROCK_MODEL_ID,
    inferenceConfig: { temperature: 0, maxTokens: 1400 },
    messages: [{
      role: "user",
      content: [
        { image: { format: imageFormat(file.type), source: { bytes } } },
        { text: "이 한국 음식점 메뉴판을 OCR 전사하듯 읽고, 실제로 보이는 매장 단서와 메뉴명·가격·분류만 JSON으로 반환하세요. 한글을 자연스러운 단어로 추측하거나 교정하지 말고 이미지의 각 글자를 그대로 옮기세요. 응답 전 상호·메뉴명의 모든 음절과 가격 숫자를 이미지에 한 번 더 대조하세요. 글자가 불명확한 메뉴는 추측해 포함하지 마세요. 상호·전화번호·주소도 이미지에 명확히 보일 때만 적고, 보이지 않으면 빈 문자열로 두세요. 설명이나 일반 재료를 만들지 마세요. JSON 외의 문장은 쓰지 마세요. 스키마: {\"restaurant\":{\"nameText\":\"보이는 상호\",\"phoneText\":\"보이는 전화번호\",\"addressText\":\"보이는 주소\"},\"menus\":[{\"name\":\"이미지와 글자 단위로 같은 한글 메뉴명\",\"price\":9000,\"category\":\"이미지에 보이는 분류\"}]}" },
      ],
    }],
  }));
  return parseMenuDocument(result);
}

async function generateMissingKnowledgeBatch(client: BedrockRuntimeClient, identities: ExtractedMenuIdentity[]): Promise<GeneratedMenuKnowledge[]> {
  const targets = identities.map(({ name, category }) => ({ name, category: category ?? "메뉴" }));
  const result = await responseText(client, new ConverseCommand({
    modelId: process.env.BEDROCK_MODEL_ID,
    inferenceConfig: { temperature: 0, maxTokens: 4000 },
    messages: [{
      role: "user",
      content: [{
        text: `다음 음식의 일반적인 음식 지식을 생성합니다: ${JSON.stringify(targets)}. JSON만 반환하세요. typicalIngredients에는 이 음식에 흔히 쓰이는 대표 재료만 넣고, allergens에는 해당 재료에서 직접 유래하는 식약처 알레르겐 ID만 고르세요. 허용 ID: egg,milk,buckwheat,peanut,soy,wheat,mackerel,crab,shrimp,pork,peach,tomato,sulfites,walnut,chicken,beef,squid,shellfish,pine-nut. 불확실한 알레르겐은 넣지 마세요. 스키마: {"menus":[{"name":"입력과 같은 메뉴명","nameEn":"English name","category":"분류","description":"일반적인 음식 설명","spiceLevel":0,"typicalIngredients":[{"name":"대표 재료","nameEn":"ingredient","allergens":["milk"]}],"cultureGuide":{"taste":{"ko":"맛","en":"taste"},"texture":{"ko":"식감","en":"texture"},"similarTo":{"ko":"외국 음식과의 쉬운 비교","en":"familiar comparison"},"howToEat":[{"ko":"먹는 방법","en":"how to eat"}],"pairing":{"ko":"곁들임","en":"pairing"},"orderTip":{"ko":"주문 팁","en":"ordering tip"}}}]}. 모든 설명과 재료는 특정 매장 레시피가 아닌 메뉴명 기반 AI 추정 참고 정보입니다.`,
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

function menuFromKnowledge(identity: ExtractedMenuIdentity, knowledge: DishKnowledgeRecord, observedAt: string, index: number, reused: boolean): MenuItem {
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
    dishKnowledge: { id: knowledge.id, source: knowledge.source, localizationStatus: knowledge.localizationStatus, reused },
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
  if (!file || file.size === 0) throw new Error("메뉴판 이미지를 첨부해 주세요.");
  if (!process.env.BEDROCK_MODEL_ID?.trim()) throw new Error("메뉴판 분석에는 BEDROCK_MODEL_ID 설정이 필요합니다.");

  const client = bedrockClient();
  const extracted = await extractMenuDocument(client, file);
  const identities = extracted.menus;
  const existing = await getDishKnowledge(identities.map((menu) => menu.name));
  const existingByName = new Map(existing.flatMap((record) => (
    dishKnowledgeLookupKeys(record).map((key) => [key, record] as const)
  )));
  const needsKnowledge = identities.filter((identity) => {
    const record = existingByName.get(normalizeDishName(identity.name));
    return !record || record.typicalIngredients.length === 0;
  });
  const generated = await generateMissingKnowledge(client, needsKnowledge);
  const generatedByName = new Map(generated.map((record) => [normalizeDishName(record.name), record]));
  const observedAt = new Date().toISOString();
  const knowledgeRecords = identities.map((identity) => {
    const key = normalizeDishName(identity.name);
    const generatedRecord = generatedByName.get(key);
    return generatedRecord
      ? buildKnowledgeRecord(identity, generatedRecord, observedAt)
      : existingByName.get(key) ?? buildKnowledgeRecord(identity, undefined, observedAt);
  });
  const scannedMenus = identities.map((identity, index) => menuFromKnowledge(
    identity,
    knowledgeRecords[index],
    observedAt,
    index,
    existingByName.has(normalizeDishName(identity.name)),
  ));
  const menus = enrichMenusWithFranchiseDisclosure(scannedMenus, extracted.restaurantHints);

  return {
    mode: "live",
    scanner: "bedrock",
    menus,
    ...(extracted.restaurantHints ? { restaurantHints: extracted.restaurantHints } : {}),
    knowledgeRecords,
    knowledgeStats: {
      reused: existing.length,
      created: needsKnowledge.length,
      officialLocalizations: knowledgeRecords.filter((record) => record.localizationStatus === "official").length,
    },
  };
}
