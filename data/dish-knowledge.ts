import type { Allergen } from "@/lib/types";

export interface DishKnowledge {
  name: string;
  aliases: string[];
  allergens: { id: Allergen; confidence: number; ingredient: string }[];
}

export const DISH_KNOWLEDGE: DishKnowledge[] = [
  {
    name: "해물파전",
    aliases: ["seafood scallion pancake", "해물전"],
    allergens: [
      { id: "wheat", confidence: .94, ingredient: "부침가루" },
      { id: "egg", confidence: .86, ingredient: "반죽의 달걀" },
      { id: "squid", confidence: .84, ingredient: "일반적인 해물 재료" },
      { id: "shrimp", confidence: .48, ingredient: "매장에 따라 사용하는 해물 재료" },
    ],
  },
  {
    name: "된장찌개",
    aliases: ["soybean paste stew"],
    allergens: [
      { id: "soy", confidence: .98, ingredient: "된장" },
      { id: "shellfish", confidence: .4, ingredient: "바지락 등 선택 재료" },
    ],
  },
  {
    name: "김치찌개",
    aliases: ["kimchi stew"],
    allergens: [
      { id: "pork", confidence: .8, ingredient: "일반적인 돼지고기 조리법" },
      { id: "shrimp", confidence: .52, ingredient: "김치의 새우젓" },
    ],
  },
  {
    name: "떡볶이",
    aliases: ["spicy rice cakes", "tteokbokki"],
    allergens: [
      { id: "soy", confidence: .78, ingredient: "고추장" },
      { id: "wheat", confidence: .62, ingredient: "고추장·어묵" },
      { id: "egg", confidence: .35, ingredient: "일부 어묵 제품" },
    ],
  },
];

function normalize(text: string) {
  return text.toLowerCase().replace(/[\s()\[\]·._-]/g, "");
}

export function findDishKnowledge(name: string): DishKnowledge | undefined {
  const target = normalize(name);
  return DISH_KNOWLEDGE.find((item) => [item.name, ...item.aliases].some((alias) => {
    const candidate = normalize(alias);
    return target === candidate || (target.includes(candidate) && candidate.length >= 3) || (candidate.includes(target) && target.length >= 3);
  }));
}
