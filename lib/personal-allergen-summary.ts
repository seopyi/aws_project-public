import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { Allergen, AllergenFinding, JudgedMenu, Profile } from "@/lib/types";

export type PersonalAllergenTone = "safe" | "ask" | "avoid" | "info";

export interface PersonalAllergenSummary {
  tone: PersonalAllergenTone;
  icon: string;
  title: string;
  description: string;
  matchingFindings: AllergenFinding[];
  referenceFindings: AllergenFinding[];
}

function selectedOfficialAllergens(profile: Profile): Set<Allergen> {
  return new Set([
    ...profile.allergies,
    ...(profile.iuisAllergens ?? []).map((item) => item.allergen),
    ...(profile.foodAllergens ?? []).flatMap((sourceId) => {
      const official = FOOD_ALLERGEN_BY_ID.get(sourceId)?.officialAllergen;
      return official ? [official] : [];
    }),
  ]);
}

function hasAllergySetting(profile: Profile): boolean {
  return profile.allergies.length > 0
    || (profile.foodAllergens?.length ?? 0) > 0
    || (profile.foodProteins?.length ?? 0) > 0
    || (profile.iuisAllergens?.length ?? 0) > 0;
}

export function summarizePersonalAllergenRisk(
  menu: JudgedMenu,
  profile: Profile,
  findings: AllergenFinding[],
): PersonalAllergenSummary {
  const selected = selectedOfficialAllergens(profile);
  const matchingFindings = findings.filter((finding) => selected.has(finding.allergen));
  const referenceFindings = findings.filter((finding) => !selected.has(finding.allergen));

  if (matchingFindings.length > 0) {
    return {
      tone: "avoid",
      icon: "!",
      title: `내 알레르기와 ${matchingFindings.length}개 겹쳐요`,
      description: `${matchingFindings.map((finding) => finding.labelKo).join("·")} 관련 원재료 근거가 있어 피하는 편이 안전해요.`,
      matchingFindings,
      referenceFindings,
    };
  }

  const configured = hasAllergySetting(profile);

  if (menu.verdict === "safe") {
    return {
      tone: "safe",
      icon: "✓",
      title: configured ? "내 알레르기와 겹치는 항목이 없어요" : "현재 설정 기준 안심하고 고를 수 있는 후보예요",
      description: configured
        ? "선택한 알레르기와 겹치는 원재료 근거가 없고, 매장에서 재료를 확인한 메뉴예요."
        : "알레르기 제한을 선택하지 않았고, 매장에서 재료를 확인한 메뉴예요.",
      matchingFindings,
      referenceFindings,
    };
  }

  if (menu.verdict === "ask") {
    return {
      tone: "ask",
      icon: "?",
      title: configured ? "내 알레르기 충돌은 없지만 확인이 필요해요" : "등록된 알레르기 경고는 없어요",
      description: configured
        ? "현재 근거에서는 겹치지 않지만, 선택한 세부 식품 정보 또는 매장 검증이 부족해요."
        : "알레르기를 선택하지 않았어요. 아직 매장 검증 전인 메뉴라 재료를 한 번 확인해 주세요.",
      matchingFindings,
      referenceFindings,
    };
  }

  return {
    tone: "info",
    icon: "i",
    title: "알레르기 항목과 직접 겹치지는 않아요",
    description: "이 메뉴의 전체 판정에는 식단·종교 조건 등 다른 설정이 반영될 수 있어요.",
    matchingFindings,
    referenceFindings,
  };
}
