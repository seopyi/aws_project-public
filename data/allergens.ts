import type { Allergen } from "@/lib/types";

export interface AllergenTaxon {
  code: number;
  id: Allergen;
  labelKo: string;
  labelEn: string;
  icon: string;
  aliases: string[];
}

// 식약처·학교급식에서 사용하는 1~19 순서와 동일하게 유지한다.
export const ALLERGEN_TAXONOMY: AllergenTaxon[] = [
  { code: 1, id: "egg", labelKo: "난류", labelEn: "Eggs", icon: "🥚", aliases: ["계란", "달걀", "난백", "난황", "마요네즈"] },
  { code: 2, id: "milk", labelKo: "우유", labelEn: "Milk", icon: "🥛", aliases: ["우유", "유제품", "치즈", "버터", "크림"] },
  { code: 3, id: "buckwheat", labelKo: "메밀", labelEn: "Buckwheat", icon: "🌾", aliases: ["메밀", "소바"] },
  { code: 4, id: "peanut", labelKo: "땅콩", labelEn: "Peanut", icon: "🥜", aliases: ["땅콩", "피넛"] },
  { code: 5, id: "soy", labelKo: "대두", labelEn: "Soybean", icon: "🫘", aliases: ["대두", "콩", "두부", "간장", "된장", "고추장"] },
  { code: 6, id: "wheat", labelKo: "밀", labelEn: "Wheat", icon: "🌾", aliases: ["밀", "밀가루", "부침가루", "튀김가루", "간장", "면"] },
  { code: 7, id: "mackerel", labelKo: "고등어", labelEn: "Mackerel", icon: "🐟", aliases: ["고등어"] },
  { code: 8, id: "crab", labelKo: "게", labelEn: "Crab", icon: "🦀", aliases: ["게", "꽃게", "대게"] },
  { code: 9, id: "shrimp", labelKo: "새우", labelEn: "Shrimp", icon: "🦐", aliases: ["새우", "새우젓", "건새우"] },
  { code: 10, id: "pork", labelKo: "돼지고기", labelEn: "Pork", icon: "🐖", aliases: ["돼지고기", "돈육", "삼겹살", "햄", "베이컨"] },
  { code: 11, id: "peach", labelKo: "복숭아", labelEn: "Peach", icon: "🍑", aliases: ["복숭아", "피치"] },
  { code: 12, id: "tomato", labelKo: "토마토", labelEn: "Tomato", icon: "🍅", aliases: ["토마토", "케첩"] },
  { code: 13, id: "sulfites", labelKo: "아황산류", labelEn: "Sulfites", icon: "⚗️", aliases: ["아황산", "산화방지제", "와인"] },
  { code: 14, id: "walnut", labelKo: "호두", labelEn: "Walnut", icon: "🌰", aliases: ["호두", "월넛"] },
  { code: 15, id: "chicken", labelKo: "닭고기", labelEn: "Chicken", icon: "🐔", aliases: ["닭고기", "계육", "치킨"] },
  { code: 16, id: "beef", labelKo: "쇠고기", labelEn: "Beef", icon: "🐄", aliases: ["쇠고기", "소고기", "우육"] },
  { code: 17, id: "squid", labelKo: "오징어", labelEn: "Squid", icon: "🦑", aliases: ["오징어", "한치"] },
  { code: 18, id: "shellfish", labelKo: "조개류", labelEn: "Shellfish", icon: "🐚", aliases: ["조개", "굴", "전복", "홍합", "바지락", "가리비"] },
  { code: 19, id: "pine-nut", labelKo: "잣", labelEn: "Pine nut", icon: "🌲", aliases: ["잣", "송자"] },
];

export const ALLERGEN_BY_ID = new Map(ALLERGEN_TAXONOMY.map((item) => [item.id, item]));
export const ALLERGEN_BY_CODE = new Map(ALLERGEN_TAXONOMY.map((item) => [item.code, item]));

export function allergensMentionedIn(text: string): Allergen[] {
  const normalized = text.toLowerCase().replace(/\s+/g, "");
  return ALLERGEN_TAXONOMY.filter((taxon) => taxon.aliases.some((alias) => normalized.includes(alias.toLowerCase().replace(/\s+/g, "")))).map((taxon) => taxon.id);
}
