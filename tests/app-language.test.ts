import assert from "node:assert/strict";
import test from "node:test";
import { browserLocale, detectPreferredLanguage } from "@/lib/app-language";

test("브라우저 언어에서 영어·일본어·중국어·한국어를 자동 감지한다", () => {
  assert.equal(detectPreferredLanguage(["en-US"]), "en");
  assert.equal(detectPreferredLanguage(["ja-JP"]), "ja");
  assert.equal(detectPreferredLanguage(["zh-TW"]), "zh");
  assert.equal(detectPreferredLanguage(["ko-KR"]), "ko");
});

test("첫 언어가 미지원이면 다음 지원 언어를 찾고, 모두 미지원이면 한국어를 쓴다", () => {
  assert.equal(detectPreferredLanguage(["fr-FR", "en-GB"]), "en");
  assert.equal(detectPreferredLanguage(["fr-FR", "de-DE"]), "ko");
  assert.equal(browserLocale("ja"), "ja-JP");
});
