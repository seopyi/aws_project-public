import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { API_ERROR_CODES, isApiErrorCode, type ApiErrorCode } from "@/lib/api-error";
import { UI_DICTIONARIES, translateApiError } from "@/lib/i18n";
import type { AppLanguage } from "@/lib/types";

const languages: AppLanguage[] = ["ko", "en", "ja", "zh"];

/** 오류 문구가 아닌 한국어 값이다. 질의어, 운영 진단용 데이터 출처 이름, API 계약 주석만 허용한다. */
const intentionalKorean = [
  'searchKakaoPlaces("음식점"',
  '"자체 Ingredient DB"',
  '"식약처 공식 19종"',
  "safetyBoundary:",
];

function routeFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return entry.name === "route.ts" ? [path] : [];
  });
}

test("API 라우트는 사람이 읽는 한국어 문장을 응답에 담지 않는다", () => {
  const violations: string[] = [];
  for (const path of routeFiles(join(process.cwd(), "app", "api"))) {
    readFileSync(path, "utf8").split(/\r?\n/).forEach((line, index) => {
      if (!/[가-힣]/.test(line)) return;
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
      if (intentionalKorean.some((allowed) => line.includes(allowed))) return;
      violations.push(`${path.replace(process.cwd(), "").replace(/\\/g, "/")}:${index + 1}: ${trimmed}`);
    });
  }
  assert.deepEqual(violations, [], `서버 문장 대신 오류 코드를 반환하세요:\n${violations.join("\n")}`);
});

test("판정 규칙 엔진은 근거를 문장이 아니라 코드로 남긴다", () => {
  const judge = readFileSync(join(process.cwd(), "lib", "judge.ts"), "utf8");
  const violations = judge.split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(({ line }) => /[가-힣]/.test(line) && !line.startsWith("//") && !line.startsWith("*") && !line.startsWith("/*"));
  assert.deepEqual(violations, [], "판정 근거는 MenuReason 코드로만 남겨야 합니다.");
});

test("사용자가 마주치는 오류 코드는 네 언어 문구를 모두 갖는다", () => {
  // 화면에 실제로 도달하는 코드만 문구를 갖는다. 나머지는 화면이 정한 기본 문구로 접힌다.
  const userFacing: ApiErrorCode[] = [
    "SCAN_IMAGE_REQUIRED", "SCAN_IMAGE_TOO_LARGE", "SCAN_MODEL_NOT_CONFIGURED", "SCAN_MODEL_NO_OUTPUT",
    "SCAN_MODEL_MAX_TOKENS", "SCAN_MODEL_BLOCKED", "SCAN_MENU_PARSE_FAILED", "SCAN_FAILED",
    "SCAN_OBSERVATION_NOT_FOUND", "SCAN_PLACE_CANDIDATE_FAILED", "SCAN_PLACE_ALREADY_RESOLVED",
    "STORE_NOT_FOUND", "MENU_NOT_FOUND", "QUESTION_NOT_FOUND", "QUESTION_CREATE_FAILED", "ANSWER_SAVE_FAILED",
    "NEARBY_LOOKUP_UNAVAILABLE", "LOCATION_REQUIRED",
    "INVALID_REPORT", "INVALID_ANSWER_MODE", "IN_PERSON_CONFIRMATION_REQUIRED", "ANSWER_NOTE_REQUIRED",
    "DATABASE_NOT_CONFIGURED", "DATABASE_UNAVAILABLE", "UNKNOWN",
  ];
  for (const code of userFacing) {
    for (const language of languages) {
      const value = UI_DICTIONARIES[language][`api.error.${code}` as keyof typeof UI_DICTIONARIES.ko];
      assert.equal(typeof value, "string", `${language}.api.error.${code} 문구가 없습니다`);
      assert.notEqual(value.trim(), "", `${language}.api.error.${code} 문구가 비어 있습니다`);
    }
  }
});

test("모르는 코드와 코드가 아닌 값은 화면이 정한 기본 문구로 접는다", () => {
  assert.equal(translateApiError("en", "SCAN_FAILED", "scan.error.analysis"), UI_DICTIONARIES.en["api.error.SCAN_FAILED"]);
  // 사전에 문구가 없는 계약 코드도, 계약에 없는 값도 기본 문구로 접힌다.
  assert.equal(translateApiError("en", "KFOOD_KIND_INVALID", "scan.error.analysis"), UI_DICTIONARIES.en["scan.error.analysis"]);
  assert.equal(translateApiError("ja", "메뉴판 분석에 실패했습니다.", "scan.error.analysis"), UI_DICTIONARIES.ja["scan.error.analysis"]);
  assert.equal(translateApiError("zh", undefined, "scan.error.analysis"), UI_DICTIONARIES.zh["scan.error.analysis"]);
});

test("오류 코드 목록은 중복 없이 유일하다", () => {
  assert.equal(new Set(API_ERROR_CODES).size, API_ERROR_CODES.length);
  assert.ok(isApiErrorCode("SCAN_FAILED"));
  assert.ok(!isApiErrorCode("SCAN_FAILED_TYPO"));
});
