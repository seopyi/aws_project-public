import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { TranslationKey, TranslationParams } from "@/lib/i18n";
import type {
  Allergen,
  Ingredient,
  IngredientAllergenEvidence,
  IngredientAllergenSource,
  JudgedMenu,
  Profile,
} from "@/lib/types";

export type PersonalAllergenTone = "safe" | "ask" | "avoid";

/** 알레르겐 하나를 실제로 들여온 재료와 그 근거다. */
export interface PersonalAllergenIngredient {
  name: string;
  nameEn: string;
  source: IngredientAllergenSource;
  detail?: string;
  evidence: IngredientAllergenEvidence[];
}

export interface PersonalAllergenMatch {
  allergen: Allergen;
  code: number;
  labelKo: string;
  labelEn: string;
  /**
   * 기준 데이터가 이 알레르겐을 확인했는지 여부다.
   * `false`는 AI만 주장한 추정이라 `judge`가 `avoid` 대신 `ask`를 만든 경우를 뜻한다.
   */
  verified: boolean;
  ingredients: PersonalAllergenIngredient[];
}

export interface PersonalAllergenSummary {
  tone: PersonalAllergenTone;
  icon: string;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  params: TranslationParams;
  /** 사용자가 선택한 조건과 겹치는 알레르겐이다. */
  matches: PersonalAllergenMatch[];
  /** 메뉴에는 있지만 사용자가 선택하지 않은 알레르겐이다. */
  reference: PersonalAllergenMatch[];
}

const TONE_ICON: Record<PersonalAllergenTone, string> = { safe: "✓", ask: "△", avoid: "!" };

function selectedOfficialAllergens(profile: Profile): Set<Allergen> {
  return new Set([
    ...profile.allergies,
    ...(profile.foodAllergens ?? []).flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);
}

function hasAllergySetting(profile: Profile): boolean {
  return profile.allergies.length > 0 || (profile.foodAllergens?.length ?? 0) > 0;
}

function ingredientEntry(ingredient: Ingredient): PersonalAllergenIngredient {
  return {
    name: ingredient.name,
    nameEn: ingredient.nameEn,
    source: ingredient.allergenSource ?? "ai-estimate",
    ...(ingredient.allergenSourceDetail ? { detail: ingredient.allergenSourceDetail } : {}),
    evidence: ingredient.allergenEvidence ?? [],
  };
}

/**
 * 판정에 실제로 쓰인 재료에서 알레르겐별 근거를 모은다.
 *
 * `judge`가 본 것과 같은 `menu.ingredients`만 읽으므로, 화면이 판정과 다른 결론을 낼 방법이 없다.
 * 확인된 알레르겐(`allergens`)과 AI만 주장한 알레르겐(`unverifiedAllergens`)은 같은 목록에 담되
 * `verified`로 구분한다. 이 구분이 곧 `avoid`와 `ask`를 가르는 기준이다.
 */
function collectMatches(ingredients: Ingredient[]): PersonalAllergenMatch[] {
  const byAllergen = new Map<Allergen, { verified: boolean; ingredients: Map<string, PersonalAllergenIngredient> }>();

  const add = (allergen: Allergen, ingredient: Ingredient, verified: boolean) => {
    const current = byAllergen.get(allergen) ?? { verified: false, ingredients: new Map() };
    // 재료 하나라도 기준 데이터로 확인됐다면 그 알레르겐은 확인된 것으로 본다.
    current.verified = current.verified || verified;
    current.ingredients.set(ingredient.name, ingredientEntry(ingredient));
    byAllergen.set(allergen, current);
  };

  for (const ingredient of ingredients) {
    for (const allergen of ingredient.allergens ?? []) {
      add(allergen, ingredient, ingredient.allergenSource !== undefined && ingredient.allergenSource !== "ai-estimate");
    }
    for (const allergen of ingredient.unverifiedAllergens ?? []) add(allergen, ingredient, false);
  }

  return [...byAllergen.entries()]
    .flatMap(([allergen, entry]) => {
      const taxon = ALLERGEN_BY_ID.get(allergen);
      if (!taxon) return [];
      return [{
        allergen,
        code: taxon.code,
        labelKo: taxon.labelKo,
        labelEn: taxon.labelEn,
        verified: entry.verified,
        ingredients: [...entry.ingredients.values()],
      }];
    })
    .sort((a, b) => Number(b.verified) - Number(a.verified) || a.code - b.code);
}

/**
 * 근거 패널이 보여줄 개인화 요약을 만든다.
 *
 * 톤은 언제나 `menu.verdict`에서만 나온다. 예전에는 이 함수가 별도 분석 결과로 톤을 직접
 * 정해서, 매장이 확인한 `safe` 메뉴에도 패널만 `avoid`를 띄우는 어긋남이 생길 수 있었다.
 * 문구는 완성된 문장이 아니라 번역 키로 돌려주므로 화면이 앱 언어로 고른다.
 */
export function summarizePersonalAllergenRisk(menu: JudgedMenu, profile: Profile): PersonalAllergenSummary {
  const selected = selectedOfficialAllergens(profile);
  const all = collectMatches(menu.ingredients);
  const matches = all.filter((item) => selected.has(item.allergen));
  const reference = all.filter((item) => !selected.has(item.allergen));
  const configured = hasAllergySetting(profile);
  const tone: PersonalAllergenTone = menu.verdict;
  const base = { tone, icon: TONE_ICON[tone], matches, reference };

  if (tone === "avoid") {
    return matches.length > 0
      ? { ...base, titleKey: "personal.avoid.title", descriptionKey: "personal.avoid.body", params: { count: matches.length, allergens: matchLabels(matches, profile.language) } }
      : { ...base, titleKey: "personal.avoidDiet.title", descriptionKey: "personal.avoidDiet.body", params: {} };
  }

  if (tone === "ask") {
    if (matches.length > 0) {
      return { ...base, titleKey: "personal.askUnverified.title", descriptionKey: "personal.askUnverified.body", params: { count: matches.length, allergens: matchLabels(matches, profile.language) } };
    }
    return configured
      ? { ...base, titleKey: "personal.ask.title", descriptionKey: "personal.ask.body", params: {} }
      : { ...base, titleKey: "personal.askNoProfile.title", descriptionKey: "personal.askNoProfile.body", params: {} };
  }

  return configured
    ? { ...base, titleKey: "personal.safe.title", descriptionKey: "personal.safe.body", params: {} }
    : { ...base, titleKey: "personal.safeNoProfile.title", descriptionKey: "personal.safeNoProfile.body", params: {} };
}

/** 사용자의 앱 언어로 알레르겐 이름을 잇는다. 한국어 이름이 다른 언어 화면에 새지 않게 한다. */
function matchLabels(matches: PersonalAllergenMatch[], language: Profile["language"]): string {
  return matches.map((item) => (language === "ko" ? item.labelKo : item.labelEn)).join(" · ");
}
