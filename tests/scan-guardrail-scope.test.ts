import assert from "node:assert/strict";
import test from "node:test";
import { menuExtractionRequest, menuKnowledgeRequest } from "@/lib/scan";
import type { ClovaOcrDocument } from "@/lib/integrations/clova-ocr";

/**
 * Converse는 guardContent 블록이 하나도 없으면 우리가 쓴 지시문까지 통째로 입력 심사한다.
 * 지시문에는 알레르기·안전 문구가 들어 있어 Guardrail의 DENY 주제와 그대로 겹치므로,
 * 지시문은 system에 두고 메뉴판에서 온 값만 guardContent로 감싸야 한다.
 */

function withGuardrailEnvironment<T>(run: () => T): T {
  const previousId = process.env.BEDROCK_GUARDRAIL_ID;
  const previousVersion = process.env.BEDROCK_GUARDRAIL_VERSION;
  process.env.BEDROCK_GUARDRAIL_ID = "gr-test";
  process.env.BEDROCK_GUARDRAIL_VERSION = "3";
  try {
    return run();
  } finally {
    if (previousId === undefined) delete process.env.BEDROCK_GUARDRAIL_ID;
    else process.env.BEDROCK_GUARDRAIL_ID = previousId;
    if (previousVersion === undefined) delete process.env.BEDROCK_GUARDRAIL_VERSION;
    else process.env.BEDROCK_GUARDRAIL_VERSION = previousVersion;
  }
}

function withoutGuardrailEnvironment<T>(run: () => T): T {
  const previousId = process.env.BEDROCK_GUARDRAIL_ID;
  const previousVersion = process.env.BEDROCK_GUARDRAIL_VERSION;
  delete process.env.BEDROCK_GUARDRAIL_ID;
  delete process.env.BEDROCK_GUARDRAIL_VERSION;
  try {
    return run();
  } finally {
    if (previousId === undefined) delete process.env.BEDROCK_GUARDRAIL_ID;
    else process.env.BEDROCK_GUARDRAIL_ID = previousId;
    if (previousVersion === undefined) delete process.env.BEDROCK_GUARDRAIL_VERSION;
    else process.env.BEDROCK_GUARDRAIL_VERSION = previousVersion;
  }
}

const ocrDocument: ClovaOcrDocument = {
  fields: [
    { index: 0, text: "떡볶이", confidence: 0.97, vertices: [] },
    { index: 1, text: "9,000", confidence: 0.99, vertices: [] },
  ],
};

const image = { bytes: new Uint8Array([1, 2, 3]), type: "image/jpeg" };

test("메뉴 추출 요청은 지시문을 system에 두고 OCR 글자만 Guardrail 심사 대상으로 넘긴다", () => {
  withGuardrailEnvironment(() => {
    const request = menuExtractionRequest(image, ocrDocument);
    assert.equal(request.system?.length, 1);
    assert.match(String(request.system?.[0] && "text" in request.system[0] ? request.system[0].text : ""), /스키마/);

    const content = request.messages?.[0]?.content ?? [];
    const guarded = content.filter((block) => "guardContent" in block);
    assert.equal(guarded.length, 1, "메뉴판에서 온 값은 guardContent 한 블록으로 넘어가야 한다");
    assert.match(String(guarded[0] && "guardContent" in guarded[0] ? guarded[0].guardContent?.text?.text : ""), /떡볶이/);
    // 태그되지 않은 text 블록이 하나라도 남으면 Guardrail이 메시지 전체를 심사한다.
    assert.equal(content.filter((block) => "text" in block).length, 0);
  });
});

test("OCR 없이 사진만 보낼 때도 Guardrail 심사 대상 블록을 비우지 않는다", () => {
  withGuardrailEnvironment(() => {
    const content = menuExtractionRequest(image).messages?.[0]?.content ?? [];
    assert.equal(content.filter((block) => "guardContent" in block).length, 1);
    assert.equal(content.filter((block) => "text" in block).length, 0);
  });
});

test("메뉴 참고 정보 요청은 안전 문구가 든 지시문을 사용자 메시지에 넣지 않는다", () => {
  withGuardrailEnvironment(() => {
    const request = menuKnowledgeRequest([{ name: "김치찌개", category: "찌개" }]);
    const systemText = String(request.system?.[0] && "text" in request.system[0] ? request.system[0].text : "");
    assert.match(systemText, /별도 기준 데이터/);
    assert.doesNotMatch(systemText, /"allergens"/);
    assert.doesNotMatch(systemText, /"allergens":\[/);

    const content = request.messages?.[0]?.content ?? [];
    assert.equal(content.length, 1);
    const guarded = content[0] && "guardContent" in content[0] ? content[0].guardContent?.text?.text : "";
    assert.equal(guarded, JSON.stringify([{ name: "김치찌개", category: "찌개" }]));
  });
});

test("Guardrail 설정이 있으면 어떤 정책이 걸렸는지 볼 수 있게 trace를 켠다", () => {
  withGuardrailEnvironment(() => {
    const request = menuKnowledgeRequest([{ name: "김치찌개", category: "찌개" }]);
    assert.deepEqual(request.guardrailConfig, {
      guardrailIdentifier: "gr-test",
      guardrailVersion: "3",
      trace: "enabled",
    });
  });
});

test("Guardrail 설정이 없으면 guardContent 대신 일반 text 블록을 보낸다", () => {
  withoutGuardrailEnvironment(() => {
    const targets = [{ name: "김치찌개", category: "찌개" }];
    const request = menuKnowledgeRequest(targets);
    assert.equal(request.guardrailConfig, undefined);
    const content = request.messages?.[0]?.content ?? [];
    assert.equal(content.filter((block) => "guardContent" in block).length, 0);
    assert.equal(content.filter((block) => "text" in block).length, 1);
    assert.equal(content[0] && "text" in content[0] ? content[0].text : "", JSON.stringify(targets));
  });
});

test("Guardrail 설정이 없는 메뉴 추출 요청도 일반 text 블록으로 유효하게 만든다", () => {
  withoutGuardrailEnvironment(() => {
    const request = menuExtractionRequest(image, ocrDocument);
    assert.equal(request.guardrailConfig, undefined);
    const content = request.messages?.[0]?.content ?? [];
    assert.equal(content.filter((block) => "guardContent" in block).length, 0);
    assert.equal(content.filter((block) => "text" in block).length, 1);
    assert.match(String(content.find((block) => "text" in block)?.text ?? ""), /떡볶이/);
  });
});
