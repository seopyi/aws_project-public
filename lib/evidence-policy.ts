import type {
  EvidenceAssessment,
  EvidenceCapabilities,
  EvidenceLevel,
  MenuItem,
} from "@/lib/types";
import type { TranslationKey } from "@/lib/i18n";

interface EvidenceDefinition {
  labelKo: string;
  limitationKo: string;
  capabilities: EvidenceCapabilities;
}

const DEFINITIONS: Record<EvidenceLevel, EvidenceDefinition> = {
  "restaurant-verified": {
    labelKo: "매장 확인",
    limitationKo: "확인 이후의 레시피 변경과 교차접촉은 주문 전에 다시 확인해야 해요.",
    capabilities: {
      canCompareKnownConflicts: true,
      canSuggestCandidate: true,
      canClaimBranchAvailability: true,
      requiresStaffConfirmation: true,
      conflictScope: "branch-confirmed",
    },
  },
  "official-brand": {
    labelKo: "브랜드 공식 공개표",
    limitationKo: "브랜드 기준 정보이며 현재 지점의 판매 여부와 교차접촉은 확인되지 않았어요.",
    capabilities: {
      canCompareKnownConflicts: true,
      canSuggestCandidate: true,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "brand-disclosed",
    },
  },
  "brand-reference-unverified": {
    labelKo: "브랜드 참고 자료",
    limitationKo: "공식 출처와 최신성을 확인하지 못해 후보 판정에는 사용하지 않아요.",
    capabilities: {
      canCompareKnownConflicts: true,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "reference-only",
    },
  },
  "public-menu-only": {
    labelKo: "공공 메뉴명 자료",
    limitationKo: "메뉴명과 번역 참고용이며 지점·현재 판매·원재료·알레르겐은 확인되지 않았어요.",
    capabilities: {
      canCompareKnownConflicts: false,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "none",
    },
  },
  "generic-dish-reference": {
    labelKo: "성분 미확인",
    limitationKo: "메뉴명과 가격만 확인했으며 일반 음식 지식은 이 매장의 재료·알레르기 판정에 사용하지 않아요.",
    capabilities: {
      canCompareKnownConflicts: false,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "reference-only",
    },
  },
  "category-only": {
    labelKo: "음식 종류 정보",
    limitationKo: "카카오 음식점 분류만 사용했으며 메뉴와 실제 재료는 연결되지 않았어요.",
    capabilities: {
      canCompareKnownConflicts: false,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "none",
    },
  },
  unknown: {
    labelKo: "근거 부족",
    limitationKo: "판정에 사용할 수 있는 원재료 근거가 없어요.",
    capabilities: {
      canCompareKnownConflicts: false,
      canSuggestCandidate: false,
      canClaimBranchAvailability: false,
      requiresStaffConfirmation: true,
      conflictScope: "none",
    },
  },
};

const LABEL_KEYS: Record<EvidenceLevel, TranslationKey> = {
  "restaurant-verified": "evidence.level.restaurantVerified",
  "official-brand": "evidence.level.officialBrand",
  "brand-reference-unverified": "evidence.level.brandReference",
  "public-menu-only": "evidence.level.publicMenu",
  "generic-dish-reference": "evidence.level.ingredientsUnverified",
  "category-only": "evidence.level.category",
  unknown: "evidence.level.unknown",
};

const LIMITATION_KEYS: Record<EvidenceLevel, TranslationKey> = {
  "restaurant-verified": "evidence.scope.restaurantVerified",
  "official-brand": "evidence.scope.officialBrand",
  "brand-reference-unverified": "evidence.scope.brandReference",
  "public-menu-only": "evidence.scope.publicMenu",
  "generic-dish-reference": "evidence.scope.ingredientsUnverified",
  "category-only": "evidence.scope.category",
  unknown: "evidence.scope.unknown",
};

export function evidenceAssessment(level: EvidenceLevel): EvidenceAssessment {
  const definition = DEFINITIONS[level];
  return {
    level,
    labelKo: definition.labelKo,
    limitationKo: definition.limitationKo,
    capabilities: { ...definition.capabilities },
  };
}

export function evidenceLabelKey(level: EvidenceLevel): TranslationKey {
  return LABEL_KEYS[level];
}

export function evidenceLimitationKey(level: EvidenceLevel): TranslationKey {
  return LIMITATION_KEYS[level];
}

/** 메뉴 자체의 메타데이터만 사용한다. 표시 문구나 이름으로 출처를 추측하지 않는다. */
export function assessMenuEvidence(menu: MenuItem): EvidenceAssessment {
  if (menu.verifiedAt) return evidenceAssessment("restaurant-verified");

  if (menu.provenance?.source === "franchise-disclosure") {
    if (menu.provenance.sourceType === "official-url"
      || menu.provenance.sourceType === "official-capture"
      || menu.provenance.sourceType === "official-provided-workbook") {
      return evidenceAssessment("official-brand");
    }
    return evidenceAssessment("brand-reference-unverified");
  }

  if (menu.provenance?.source === "curated-demo"
    || menu.provenance?.source === "ai-menu-scan"
    || menu.dishKnowledge
    || menu.ingredients.length > 0) {
    return evidenceAssessment("generic-dish-reference");
  }

  return evidenceAssessment("unknown");
}
