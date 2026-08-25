import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseTranslationCandidate,
  translationValidationFlags,
} from "@/lib/reference-translation";

test("출처에서 가장 자주 등장한 번역을 결정적으로 선택한다", () => {
  const selected = chooseTranslationCandidate([
    { name: "Yukhoe", description: "Raw beef", count: 2, sourceRef: "a" },
    { name: "Beef Tartare", description: "Raw beef", count: 8, sourceRef: "b" },
  ]);
  assert.equal(selected?.candidate.name, "Beef Tartare");
  assert.equal(selected?.candidateCount, 2);
  assert.equal(selected?.confidence, 0.8);
});

test("육회의 의미 없는 영어 오역을 검토 대상으로 표시한다", () => {
  assert.deepEqual(translationValidationFlags("육회", "Beef Tartare", "en"), []);
  assert.ok(translationValidationFlags("육회", "Six times", "en").includes("known-food-mismatch"));
});

test("허브 타임을 시간으로 번역하면 의미 불일치로 표시한다", () => {
  assert.deepEqual(translationValidationFlags("타임", "Thyme", "en"), []);
  assert.ok(translationValidationFlags("타임", "Time", "en").includes("known-food-mismatch"));
});

test("낮은 출처 합의와 번역되지 않은 한글을 표시한다", () => {
  const flags = translationValidationFlags("김치찌개", "김치찌개", "en", 3, 0.5);
  assert.ok(flags.includes("contains-korean"));
  assert.ok(flags.includes("multiple-source-candidates"));
  assert.ok(flags.includes("low-source-agreement"));
});
