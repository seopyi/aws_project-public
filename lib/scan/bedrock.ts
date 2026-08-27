import { BedrockRuntimeClient, ConverseCommand, type ContentBlock, type ConverseCommandInput } from "@aws-sdk/client-bedrock-runtime";
import { ApiError, apiError } from "@/lib/api-error";
import { compactOcrDocument, type ClovaOcrDocument } from "@/lib/integrations/clova-ocr";
import { imageFormat, parseGeneratedKnowledge, parseMenuDocument } from "@/lib/scan/parsing";
import type { ExtractedMenuDocument, ExtractedMenuIdentity, GeneratedMenuKnowledge } from "@/lib/scan/types";
import type { AppLanguage } from "@/lib/types";

export function guardrailConfig(): { guardrailIdentifier: string; guardrailVersion: string; trace: "enabled" } | undefined {
  const guardrailIdentifier = process.env.BEDROCK_GUARDRAIL_ID?.trim();
  const guardrailVersion = process.env.BEDROCK_GUARDRAIL_VERSION?.trim();
  if (!guardrailIdentifier || !guardrailVersion) return undefined;
  return { guardrailIdentifier, guardrailVersion, trace: "enabled" };
}

function userTextContent(value: string, guardrail: ReturnType<typeof guardrailConfig>): ContentBlock {
  const text = value.trim() || "(내용 없음)";
  return guardrail
    ? { guardContent: { text: { text } } }
    : { text };
}

async function responseText(client: BedrockRuntimeClient, command: ConverseCommand): Promise<string> {
  const response = await client.send(command);
  if (response.stopReason === "guardrail_intervened") {
    console.error("bedrock guardrail intervened", JSON.stringify(response.trace?.guardrail ?? {}));
    throw apiError("SCAN_MODEL_BLOCKED", 502);
  }
  const result = response.output?.message?.content?.find((item) => "text" in item)?.text;
  if (!result) throw apiError("SCAN_MODEL_NO_OUTPUT", 502);
  if (response.stopReason === "max_tokens") throw apiError("SCAN_MODEL_MAX_TOKENS", 502);
  return result;
}

export function createBedrockClient(): BedrockRuntimeClient {
  const bearerToken = process.env.AWS_BEARER_TOKEN_BEDROCK?.trim();
  return new BedrockRuntimeClient({
    region: process.env.AWS_REGION ?? "ap-northeast-2",
    ...(bearerToken ? {
      token: { token: bearerToken },
      authSchemePreference: ["httpBearerAuth"],
    } : {}),
  });
}

export function menuExtractionRequest(image: { bytes: Uint8Array; type: string }, ocrDocument?: ClovaOcrDocument): ConverseCommandInput {
  const guardrail = guardrailConfig();
  return {
    modelId: process.env.BEDROCK_MODEL_ID,
    ...(guardrail ? { guardrailConfig: guardrail } : {}),
    inferenceConfig: { temperature: 0, maxTokens: 3200 },
    system: [{ text: `당신은 한국 음식점 메뉴판 사진을 JSON으로 옮기는 정리기입니다. 사진에 실제로 보이는 매장 단서와 메뉴명·가격·분류만 반환하세요. OCR 글자를 자연스러운 단어로 추측하거나 교정하지 말고 원문 그대로 사용하세요. 이미지의 배치로 같은 행의 메뉴명과 가격을 연결하세요. 불명확한 메뉴는 추측해 포함하지 마세요. 설명이나 재료를 만들지 말고 JSON 외의 문장은 쓰지 마세요. CLOVA OCR 결과가 함께 오면 각 메뉴에 메뉴명과 가격 양쪽에 사용한 모든 OCR 번호를 sourceFieldIndexes로 넣고, OCR에 없는 글자나 가격은 교정하거나 추측하지 마세요. 스키마: {"restaurant":{"nameText":"보이는 상호","phoneText":"보이는 전화번호","addressText":"보이는 주소"},"menus":[{"name":"OCR 원문 메뉴명","price":9000,"category":"보이는 분류","sourceFieldIndexes":[12,13]}]}` }],
    messages: [{
      role: "user",
      content: [
        { image: { format: imageFormat(image.type), source: { bytes: image.bytes } } },
        userTextContent(ocrDocument
          ? `CLOVA OCR이 추출한 글자·위치·신뢰도:\n${compactOcrDocument(ocrDocument)}`
          : "CLOVA OCR 결과 없음. 사진만 보고 정리하세요.", guardrail),
      ],
    }],
  };
}

export async function extractMenuDocument(client: BedrockRuntimeClient, file: File, ocrDocument?: ClovaOcrDocument): Promise<ExtractedMenuDocument> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await responseText(client, new ConverseCommand(menuExtractionRequest({ bytes, type: file.type }, ocrDocument)));
  return parseMenuDocument(result, ocrDocument);
}

export function menuKnowledgeRequest(targets: Array<{ name: string; category: string }>, preferredLanguage: AppLanguage = "ko"): ConverseCommandInput {
  const guardrail = guardrailConfig();
  return {
    modelId: process.env.BEDROCK_MODEL_ID,
    ...(guardrail ? { guardrailConfig: guardrail } : {}),
    inferenceConfig: { temperature: 0, maxTokens: 6000 },
    system: [{
      text: `입력으로 받은 메뉴명에 대한 일반적인 음식 참고 정보를 생성합니다. 현재 사용자가 선택한 화면 언어는 ${preferredLanguage}이며, 네 언어 설명 중 해당 언어를 특히 자연스럽게 작성하세요. JSON만 반환하세요.

작성 규칙:
- 사진 속 특정 매장이 실제로 쓰는 재료·조리법·맛·양·원산지·제공 방식을 보았거나 확인한 것처럼 쓰지 마세요.
- 메뉴명만으로 확정할 수 없는 사실은 만들지 마세요. 널리 알려진 일반 특성만 조건형 표현(보통, 흔히, ~할 수 있음)으로 작성하세요.
- descriptions의 ko·en·ja·zh는 같은 의미의 자연스러운 한국어·영어·일본어·중국어 설명이어야 합니다. 음식 종류를 이해하기 위한 짧은 일반 설명만 작성하고 특정 재료가 반드시 들어간다고 단정하지 마세요.
- taste, texture, howToEat, pairing, orderTip도 일반적인 경향이나 선택 가능한 팁으로만 작성하세요. 특정 식당의 실제 제공 방식처럼 표현하지 마세요.
- 이 응답은 음식 이해용 참고 정보입니다. 알레르기·알레르겐·안전·위험·회피·의학적 판정이나 재료 확인 권고를 어떤 언어로도 쓰지 마세요. 그 판단은 별도 기준 데이터와 직원 확인 화면이 담당합니다.
- similarTo는 추천 메뉴가 아니라 이해를 돕는 음식 유형 비교입니다. 우열·동일함·정확한 맛을 단정하지 마세요.
- 메뉴명이 모호하거나 충분히 아는 음식이 아니어도 description은 확정할 수 있는 음식 종류 수준의 짧은 일반 설명을 작성하세요. 구체적인 맛·재료·조리법은 지어내지 말고, 재료·먹는 법은 빈 배열로 둘 수 있습니다.
- typicalIngredients에는 이 음식에 흔히 쓰일 수 있는 대표 재료의 이름만 넣으세요. 알레르겐은 출력하지 마세요. 앱이 별도 기준 데이터로 판정합니다.

스키마: {"menus":[{"name":"입력과 같은 메뉴명","nameEn":"English name","category":"분류","descriptions":{"ko":"한국어 일반 설명","en":"English general description","ja":"日本語の一般説明","zh":"中文一般说明"},"spiceLevel":0,"typicalIngredients":[{"name":"대표 재료","nameEn":"ingredient"}],"cultureGuide":{"taste":{"ko":"일반적인 맛 경향","en":"typical taste tendency","ja":"一般的な味の傾向","zh":"一般味道倾向"},"texture":{"ko":"일반적인 식감 경향","en":"typical texture tendency","ja":"一般的な食感の傾向","zh":"一般口感倾向"},"similarTo":{"ko":"이해를 돕는 음식 유형 비교","en":"a broad food-type comparison","ja":"料理タイプの大まかな比較","zh":"大致相似的食物类型"},"howToEat":[{"ko":"선택 가능한 일반적 먹는 팁","en":"an optional general eating tip","ja":"一般的な食べ方のヒント","zh":"一般食用提示"}],"pairing":{"ko":"흔한 곁들임 예시","en":"a common pairing example","ja":"一般的な組み合わせ例","zh":"常见搭配示例"},"orderTip":{"ko":"맵기·양·곁들임 같은 일반 주문 팁","en":"a general ordering tip about spice, portion, or pairing","ja":"辛さ・量・組み合わせに関する一般的な注文のヒント","zh":"关于辣度、分量或搭配的一般点餐提示"}}}]}. 모든 출력은 메뉴명 기반의 일반 참고 정보이며 실제 매장 정보가 아닙니다.`,
    }],
    messages: [{
      role: "user",
      content: [userTextContent(JSON.stringify(targets), guardrail)],
    }],
  };
}

async function generateMissingKnowledgeBatch(client: BedrockRuntimeClient, identities: ExtractedMenuIdentity[], preferredLanguage: AppLanguage): Promise<GeneratedMenuKnowledge[]> {
  const targets = identities.map(({ name, category }) => ({ name, category: category ?? "메뉴" }));
  const result = await responseText(client, new ConverseCommand(menuKnowledgeRequest(targets, preferredLanguage)));
  return parseGeneratedKnowledge(result);
}

function isGuardrailBlock(error: unknown): boolean {
  return error instanceof ApiError && error.code === "SCAN_MODEL_BLOCKED";
}

export async function generateMissingKnowledge(
  client: BedrockRuntimeClient,
  identities: ExtractedMenuIdentity[],
  preferredLanguage: AppLanguage,
): Promise<{ generated: GeneratedMenuKnowledge[]; blocked: ExtractedMenuIdentity[] }> {
  const generated: GeneratedMenuKnowledge[] = [];
  const blocked: ExtractedMenuIdentity[] = [];
  for (let index = 0; index < identities.length; index += 3) {
    const batch = identities.slice(index, index + 3);
    try {
      generated.push(...await generateMissingKnowledgeBatch(client, batch, preferredLanguage));
      continue;
    } catch (error) {
      if (!isGuardrailBlock(error)) throw error;
      if (batch.length === 1) {
        blocked.push(batch[0]);
        continue;
      }
    }
    for (const identity of batch) {
      try {
        generated.push(...await generateMissingKnowledgeBatch(client, [identity], preferredLanguage));
      } catch (error) {
        if (!isGuardrailBlock(error)) throw error;
        blocked.push(identity);
      }
    }
  }
  return { generated, blocked };
}
