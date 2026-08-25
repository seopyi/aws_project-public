import { ALLERGEN_BY_ID } from "@/data/allergens";
import { CHAIN_RECORD_BY_ALIAS, CUISINE_RISK_RULES, type ChainAllergenRecord, type CuisineRiskRule } from "@/data/cuisine-risk";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { Allergen, Diet, Profile } from "@/lib/types";

/**
 * 입장 전 스크리닝 레이어.
 *
 * 카카오가 주는 `category_name`만으로 "이 종류 음식점에서 무엇을 확인해야 하는지"를 만든다.
 * 매장 레시피 근거가 아니므로 등급은 확인할 항목의 양만 나타내고, `safe`에 해당하는 값이 없다.
 */
export type PlaceRiskLevel = "few-checks" | "many-checks" | "avoid-suggested";

export interface ParsedKakaoCategory {
  segments: string[];
  /** "음식점" 다음 칸. 없으면 undefined. */
  cuisineGroup?: string;
  /** 가장 구체적인 음식 종류 칸. */
  cuisineDetail?: string;
  /** 체인 브랜드로 추정되는 마지막 칸. 개인 식당은 undefined. */
  brand?: string;
}

export interface PlaceRiskAssessment {
  level: PlaceRiskLevel;
  /** 적용된 카테고리 규칙. 매칭 실패 시 undefined. */
  rule?: CuisineRiskRule;
  category: ParsedKakaoCategory;
  chain?: ChainAllergenRecord;
  /** 프로필과 겹치는, 이 음식 종류에서 통상 쓰이는 알레르겐. */
  conflictingAllergens: Allergen[];
  /** 메뉴명에 드러나지 않아 특히 놓치기 쉬운 충돌 항목. */
  hiddenConflicts: Allergen[];
  conflictingDiets: Diet[];
  /** 확인해야 할 항목 수. 등급 산정 근거. */
  checkCount: number;
  basisKo: string;
  /** 이 판단이 매장 레시피 확인이 아님을 항상 명시한다. */
  disclaimerKo: string;
}

const dietLabelsKo: Record<Diet, string> = {
  halal: "할랄",
  vegetarian: "채식",
  vegan: "비건",
  "no-pork": "돼지고기 제외",
  "no-beef": "소고기 제외",
};

export function dietLabelKo(diet: Diet): string {
  return dietLabelsKo[diet];
}

export function allergenLabelKo(allergen: Allergen): string {
  return ALLERGEN_BY_ID.get(allergen)?.labelKo ?? allergen;
}

export function parseKakaoCategory(categoryName: string): ParsedKakaoCategory {
  const segments = categoryName.split(">").map((part) => part.trim()).filter(Boolean);
  const withoutRoot = segments[0] === "음식점" ? segments.slice(1) : segments;
  if (withoutRoot.length === 0) return { segments };

  // 마지막 칸이 어떤 카테고리 규칙에도 걸리지 않으면 브랜드명으로 본다.
  const last = withoutRoot[withoutRoot.length - 1];
  const lastIsCategory = CUISINE_RISK_RULES.some((rule) => rule.keywords.some((keyword) => last.includes(keyword)));
  const brand = withoutRoot.length >= 2 && !lastIsCategory ? last : undefined;
  const cuisineSegments = brand ? withoutRoot.slice(0, -1) : withoutRoot;

  return {
    segments,
    cuisineGroup: cuisineSegments[0],
    cuisineDetail: cuisineSegments[cuisineSegments.length - 1],
    brand,
  };
}

function matchRule(category: ParsedKakaoCategory): CuisineRiskRule | undefined {
  // 구체적인 칸(국밥)이 상위 칸(한식)보다 우선하도록 뒤에서부터 본다.
  const candidates = [...(category.segments)].reverse();
  let best: { rule: CuisineRiskRule; length: number } | undefined;
  for (const segment of candidates) {
    for (const rule of CUISINE_RISK_RULES) {
      for (const keyword of rule.keywords) {
        if (!segment.includes(keyword)) continue;
        if (!best || keyword.length > best.length) best = { rule, length: keyword.length };
      }
    }
    if (best) return best.rule;
  }
  return undefined;
}

function findChain(brand: string | undefined): ChainAllergenRecord | undefined {
  if (!brand) return undefined;
  return CHAIN_RECORD_BY_ALIAS.get(brand.toLowerCase());
}

/** 프로필의 세부 식품 선택 중 공식 19종으로 환산되는 것들을 합친다. */
function profileAllergens(profile: Profile): Allergen[] {
  const fromFoods = (profile.foodAllergens ?? []).flatMap((sourceId) => {
    const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
    return official ? [official] : [];
  });
  return [...new Set([...profile.allergies, ...fromFoods])];
}

export function assessPlaceRisk(place: KakaoPlace, profile: Profile): PlaceRiskAssessment {
  const category = parseKakaoCategory(place.categoryName);
  const rule = matchRule(category);
  const chain = findChain(category.brand);
  const mine = profileAllergens(profile);

  const conflictingAllergens = rule ? rule.typicalAllergens.filter((allergen) => mine.includes(allergen)) : [];
  const hiddenConflicts = rule ? rule.hiddenAllergens.filter((allergen) => mine.includes(allergen)) : [];
  const conflictingDiets = rule ? rule.dietConflicts.filter((diet) => profile.diets.includes(diet)) : [];
  const checkCount = new Set([...conflictingAllergens, ...hiddenConflicts]).size + conflictingDiets.length;

  // 식이 조건 충돌은 음식 종류 자체가 조건에 맞지 않다는 뜻이라 회피 권장까지 올린다.
  const level: PlaceRiskLevel = !rule
    ? "many-checks"
    : conflictingDiets.length > 0 || checkCount >= 3
      ? "avoid-suggested"
      : checkCount > 0 ? "many-checks" : "few-checks";

  const basisKo = rule
    ? `카카오 분류 "${category.cuisineDetail ?? category.segments.join(" > ")}" 기준 · ${rule.labelKo}에서 통상 쓰이는 재료`
    : "카카오 분류로는 음식 종류를 특정하지 못했어요.";

  return {
    level,
    rule,
    category,
    chain,
    conflictingAllergens,
    hiddenConflicts,
    conflictingDiets,
    checkCount,
    basisKo,
    disclaimerKo: "음식 종류에 대한 일반 지식이며 이 매장의 실제 레시피를 확인한 결과가 아닙니다.",
  };
}

export const RISK_LEVEL_META: Record<PlaceRiskLevel, { label: string; icon: string; helper: string }> = {
  "few-checks": { label: "기본 확인", icon: "i", helper: "카테고리 일반 정보 · 직원 확인 필요" },
  "many-checks": { label: "확인 필요", icon: "!", helper: "입장 전에 직원에게 물어보세요" },
  "avoid-suggested": { label: "피하는 편이 좋음", icon: "×", helper: "선택한 조건과 충돌할 가능성이 높아요" },
};

/** 지도 핀·목록에 쓰는 짧은 요약. */
export function riskSummaryKo(assessment: PlaceRiskAssessment): string {
  if (!assessment.rule) return "음식 종류 미확인 · 직원 확인 필요";
  if (assessment.checkCount === 0) return `${assessment.rule.labelKo} · 내 조건과 겹치는 통상 재료 없음`;
  const parts = [
    ...assessment.conflictingAllergens.map(allergenLabelKo),
    ...assessment.conflictingDiets.map(dietLabelKo),
  ];
  return `${assessment.rule.labelKo} · ${[...new Set(parts)].join("·")} 확인 필요`;
}
