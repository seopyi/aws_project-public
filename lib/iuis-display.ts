import { ALLERGEN_BY_ID } from "@/data/allergens";
import type { Allergen, IuisProteinDetail } from "@/lib/types";

const PROTEIN_FAMILIES: { pattern: RegExp; label: string }[] = [
  { pattern: /ovomucoid/i, label: "오보뮤코이드(난백)" },
  { pattern: /ovalbumin/i, label: "오발부민(난백)" },
  { pattern: /ovotransferrin|conalbumin/i, label: "오보트랜스페린(난백)" },
  { pattern: /lysozyme/i, label: "라이소자임" },
  { pattern: /alpha[- ]?lactalbumin/i, label: "알파락트알부민" },
  { pattern: /beta[- ]?lactoglobulin/i, label: "베타락토글로불린" },
  { pattern: /casein/i, label: "카제인 단백질" },
  { pattern: /2S albumin/i, label: "2S 알부민 저장 단백질" },
  { pattern: /vicilin|7S globulin/i, label: "비실린(7S 글로불린) 저장 단백질" },
  { pattern: /legumin|11S globulin/i, label: "레구민(11S 글로불린) 저장 단백질" },
  { pattern: /non[- ]?specific lipid[- ]?transfer|lipid transfer protein|nsLTP/i, label: "지질전달 단백질" },
  { pattern: /alpha[- ]?amylase.*trypsin inhibitor/i, label: "알파아밀라아제·트립신 억제 단백질" },
  { pattern: /trypsin inhibitor/i, label: "트립신 억제 단백질" },
  { pattern: /gliadin/i, label: "글리아딘(밀 글루텐)" },
  { pattern: /glutenin/i, label: "글루테닌(밀 글루텐)" },
  { pattern: /profilin/i, label: "프로필린 단백질" },
  { pattern: /tropomyosin/i, label: "트로포미오신 근육 단백질" },
  { pattern: /arginine kinase/i, label: "아르기닌 키나아제" },
  { pattern: /parvalbumin/i, label: "파르발부민 근육 단백질" },
  { pattern: /serum albumin/i, label: "혈청 알부민" },
  { pattern: /collagen/i, label: "콜라겐 단백질" },
  { pattern: /myosin/i, label: "미오신 근육 단백질" },
  { pattern: /troponin/i, label: "트로포닌 근육 단백질" },
  { pattern: /hemocyanin/i, label: "헤모시아닌 단백질" },
  { pattern: /chitinase/i, label: "키티나아제 방어 단백질" },
  { pattern: /thaumatin[- ]?like/i, label: "타우마틴 유사 방어 단백질" },
  { pattern: /pathogenesis[- ]?related.*10|PR[- ]?10/i, label: "PR-10 식물 방어 단백질" },
  { pattern: /enolase/i, label: "에놀라아제 효소" },
  { pattern: /aldolase/i, label: "알돌라아제 효소" },
  { pattern: /cyclophilin/i, label: "사이클로필린 단백질" },
  { pattern: /heat shock protein/i, label: "열충격 단백질" },
  { pattern: /peroxiredoxin/i, label: "퍼옥시레독신 효소" },
];

export function friendlyIuisProteinName(allergen: Allergen, biochemicalName?: string): string {
  const food = ALLERGEN_BY_ID.get(allergen)?.labelKo ?? "식품";
  return friendlyFoodProteinName(food, biochemicalName);
}

export function friendlyFoodProteinName(food: string, biochemicalName?: string): string {
  const biochemical = biochemicalName?.trim() ?? "";
  const family = PROTEIN_FAMILIES.find((item) => item.pattern.test(biochemical));
  return family ? `${food} ${family.label}` : `${food} 알레르겐 단백질`;
}

export function iuisProteinPresentation(allergen: Allergen, detail: Pick<IuisProteinDetail, "name" | "biochemicalName" | "molecularMass">) {
  return {
    title: friendlyIuisProteinName(allergen, detail.biochemicalName),
    standardCode: detail.name,
    technical: detail.biochemicalName === "Biochemical name not listed" ? "영문 생화학명 미등록" : detail.biochemicalName,
    mass: detail.molecularMass,
  };
}

export function foodProteinPresentation(food: string, detail: Pick<IuisProteinDetail, "name" | "biochemicalName" | "molecularMass">) {
  return {
    title: friendlyFoodProteinName(food, detail.biochemicalName),
    standardCode: detail.name,
    technical: detail.biochemicalName === "Biochemical name not listed" ? "영문 생화학명 미등록" : detail.biochemicalName,
    mass: detail.molecularMass,
  };
}

export function friendlyIsoallergenName(proteinName: string, isoallergenName: string): string {
  const prefix = `${proteinName}.`;
  const variant = isoallergenName.startsWith(prefix) ? isoallergenName.slice(prefix.length) : isoallergenName.split(".").at(-1);
  return variant && variant !== isoallergenName ? `세부 변이 ${variant}` : "세부 단백질 변이";
}
