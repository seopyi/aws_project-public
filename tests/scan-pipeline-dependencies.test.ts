import assert from "node:assert/strict";
import test from "node:test";
import type { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { analyzeMenuWithDependencies, type ScanDependencies } from "@/lib/scan";

test("스캔 파이프라인은 외부 OCR·Bedrock·DB 호출을 어댑터로 대체할 수 있다", async () => {
  const previousModel = process.env.BEDROCK_MODEL_ID;
  process.env.BEDROCK_MODEL_ID = "test-model";
  const calls: string[] = [];
  const dependencies: ScanDependencies = {
    createBedrockClient: () => {
      calls.push("bedrock-client");
      return {} as BedrockRuntimeClient;
    },
    hasClovaOcrConfiguration: () => false,
    recognizeMenuText: async () => { throw new Error("OCR_SHOULD_NOT_RUN"); },
    extractMenuDocument: async () => {
      calls.push("extract");
      return { menus: [{ name: "의존성테스트국", price: 12000, category: "국", ocrVerified: true }] };
    },
    generateMissingKnowledge: async (_client, identities) => {
      calls.push("knowledge");
      return {
        generated: identities.map((identity) => ({
          name: identity.name,
          nameEn: "Dependency Test Soup",
          category: "Soup",
          descriptions: { ko: "일반 국 요리 설명", en: "A general soup description.", ja: "一般的なスープの説明", zh: "一般汤类说明" },
          typicalIngredients: [],
        })),
        blocked: [],
      };
    },
    getDishKnowledge: async () => {
      calls.push("knowledge-db");
      return [];
    },
    fetchIngredientAllergenFacts: async () => {
      calls.push("allergen-db");
      return new Map();
    },
  };

  try {
    const result = await analyzeMenuWithDependencies(
      new File([new Uint8Array([1])], "menu.png", { type: "image/png" }),
      "live",
      "ko",
      dependencies,
    );
    assert.equal(result.scanner, "bedrock");
    assert.equal(result.menus.length, 1);
    assert.equal(result.menus[0].name, "의존성테스트국");
    assert.equal(result.menus[0].price, 12000);
    assert.deepEqual(calls, ["bedrock-client", "extract", "knowledge-db", "knowledge", "allergen-db"]);
  } finally {
    if (previousModel === undefined) delete process.env.BEDROCK_MODEL_ID;
    else process.env.BEDROCK_MODEL_ID = previousModel;
  }
});
