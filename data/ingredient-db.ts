import type { Allergen, Diet } from "@/lib/types";

export interface IngredientKnowledge {
  name: string;
  aliases: string[];
  allergens: { id: Allergen; confidence: number; note: string }[];
  violates?: Diet[];
  components?: string[];
}

export const INGREDIENT_DB: IngredientKnowledge[] = [
  { name: "간장", aliases: ["양조간장", "진간장", "국간장", "soy sauce"], allergens: [
    { id: "soy", confidence: .98, note: "간장의 기본 원료는 대두입니다." },
    { id: "wheat", confidence: .9, note: "일반 양조간장에는 밀이 사용되는 경우가 많습니다." },
  ], components: ["대두", "밀"] },
  { name: "된장", aliases: ["soybean paste"], allergens: [{ id: "soy", confidence: .98, note: "된장은 대두 발효 식품입니다." }], components: ["대두"] },
  { name: "고추장", aliases: ["gochujang"], allergens: [
    { id: "soy", confidence: .88, note: "고추장에 메주·대두 성분이 쓰일 수 있습니다." },
    { id: "wheat", confidence: .78, note: "시판 고추장에 밀 성분이 쓰일 수 있습니다." },
  ] },
  { name: "마요네즈", aliases: ["mayonnaise", "마요"], allergens: [{ id: "egg", confidence: .98, note: "일반 마요네즈의 유화 원료는 난류입니다." }], components: ["난류"] },
  { name: "부침가루", aliases: ["튀김가루", "밀가루", "flour"], allergens: [{ id: "wheat", confidence: .98, note: "부침가루·밀가루의 주원료는 밀입니다." }], components: ["밀"] },
  { name: "두부", aliases: ["tofu"], allergens: [{ id: "soy", confidence: .99, note: "두부의 주원료는 대두입니다." }], components: ["대두"] },
  { name: "새우젓", aliases: ["shrimp paste"], allergens: [{ id: "shrimp", confidence: .99, note: "새우젓은 새우를 원료로 합니다." }], components: ["새우"] },
  { name: "어묵", aliases: ["fish cake"], allergens: [
    { id: "wheat", confidence: .72, note: "어묵 결착 원료에 밀가루가 사용될 수 있습니다." },
    { id: "egg", confidence: .45, note: "제품에 따라 난류가 사용될 수 있습니다." },
  ], violates: ["vegetarian", "vegan"] },
  { name: "치즈", aliases: ["cheese"], allergens: [{ id: "milk", confidence: .99, note: "치즈는 우유 유래 식품입니다." }], components: ["우유"] },
];

function normalize(text: string) {
  return text.toLowerCase().replace(/[\s_-]/g, "");
}

export function findIngredientKnowledge(name: string): IngredientKnowledge | undefined {
  const target = normalize(name);
  return INGREDIENT_DB.find((item) => [item.name, ...item.aliases].some((alias) => {
    const value = normalize(alias);
    return target === value || (value.length >= 2 && target.includes(value));
  }));
}
