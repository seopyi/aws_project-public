import assert from "node:assert/strict";
import test from "node:test";
import { interpolationVariables, translate, UI_DICTIONARIES } from "../lib/i18n";
import type { AppLanguage } from "../lib/types";

const languages: AppLanguage[] = ["ko", "en", "ja", "zh"];

test("all UI dictionaries have identical non-empty keys", () => {
  const referenceKeys = Object.keys(UI_DICTIONARIES.ko).sort();
  for (const language of languages) {
    const dictionary = UI_DICTIONARIES[language];
    assert.deepEqual(Object.keys(dictionary).sort(), referenceKeys, `${language} keys differ from ko`);
    for (const [key, value] of Object.entries(dictionary)) {
      assert.equal(typeof value, "string", `${language}.${key} must be a string`);
      assert.notEqual(value.trim(), "", `${language}.${key} must not be empty`);
    }
  }
});

test("interpolation variables match across languages", () => {
  for (const key of Object.keys(UI_DICTIONARIES.ko) as (keyof typeof UI_DICTIONARIES.ko)[]) {
    const expected = interpolationVariables(UI_DICTIONARIES.ko[key]);
    for (const language of languages) {
      assert.deepEqual(interpolationVariables(UI_DICTIONARIES[language][key]), expected, `${language}.${key} variables differ`);
    }
  }
});

test("translator selects a language and interpolates values", () => {
  assert.equal(translate("en", "home.hero.line2"), "Just scan it.");
  assert.equal(translate("ja", "results.found", { count: 3 }), "3件のメニューが見つかりました");
  assert.equal(translate("zh", "nearby.results", { keyword: "烤肉", count: 4 }), "烤肉 餐厅 4 家");
});
