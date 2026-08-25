import type { Allergen, Diet, LocalizedText } from "@/lib/types";

/**
 * 카카오 `category_name`은 "음식점 > 한식 > 국밥" 형태이고, 체인점은 마지막 칸에 브랜드명이 붙는다.
 * (예: "음식점 > 간식 > 제과,베이커리 > 아티제")
 *
 * 이 파일의 데이터는 "이 종류 음식에서 통상 쓰이는 재료" 지식이며 특정 매장의 레시피가 아니다.
 * 따라서 어떤 규칙도 메뉴를 `safe`로 승격시키지 않고, 직원에게 확인할 항목만 늘린다.
 */
export interface CuisineRiskRule {
  id: string;
  /** category_name 칸에 이 문자열이 포함되면 규칙이 적용된다. 긴 키워드가 우선한다. */
  keywords: string[];
  labelKo: string;
  labelEn: string;
  icon: string;
  /** 이 음식 종류에서 통상 쓰이는 공식 19종 알레르겐. */
  typicalAllergens: Allergen[];
  /** 육수·소스처럼 메뉴명에 드러나지 않아 특히 놓치기 쉬운 항목. */
  hiddenAllergens: Allergen[];
  /** 이 음식 종류가 통상 충족하지 못하는 식이 조건. */
  dietConflicts: Diet[];
  /** 조건과 무관하게 이 종류에서 항상 물어볼 가치가 있는 질문. */
  signatureQuestion: LocalizedText;
  /** 답변 UI를 문장 추측이 아니라 데이터에서 명시적으로 결정한다. */
  signatureResponseMode: "yes-no" | "open";
}

export const CUISINE_RISK_RULES: CuisineRiskRule[] = [
  {
    id: "gukbap",
    keywords: ["국밥", "돼지국밥", "순대", "감자탕", "설렁탕", "곰탕"],
    labelKo: "국밥·탕류",
    labelEn: "Korean soup rice",
    icon: "🍲",
    typicalAllergens: ["pork", "beef", "soy", "wheat"],
    hiddenAllergens: ["pork", "wheat", "soy"],
    dietConflicts: ["halal", "vegetarian", "vegan", "no-pork", "no-beef"],
    signatureQuestion: {
      ko: "육수를 무엇으로 우렸나요? (돼지뼈·소뼈·멸치)",
      en: "What is the broth made from — pork bone, beef bone, or anchovy?",
      ja: "スープは何から取っていますか（豚骨・牛骨・煮干し）？",
      zh: "汤底是用什么熬的（猪骨、牛骨或小鱼干）？",
    },
    signatureResponseMode: "open",
  },
  {
    id: "bakery",
    keywords: ["제과", "베이커리", "빵", "디저트", "케이크", "도넛"],
    labelKo: "제과·베이커리",
    labelEn: "Bakery",
    icon: "🥐",
    typicalAllergens: ["wheat", "egg", "milk", "soy"],
    hiddenAllergens: ["walnut", "peanut", "pine-nut"],
    dietConflicts: ["vegan"],
    signatureQuestion: {
      ko: "같은 진열대·조리대에서 견과류 제품을 함께 다루나요?",
      en: "Are nut products handled on the same counter or display?",
      ja: "同じ陳列台や調理台でナッツ製品も扱いますか？",
      zh: "同一个陈列台或操作台会处理坚果制品吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "southeast-asian",
    keywords: ["동남아", "베트남", "태국", "쌀국수", "아시아음식"],
    labelKo: "동남아 음식",
    labelEn: "Southeast Asian",
    icon: "🍜",
    typicalAllergens: ["peanut", "shrimp", "crab", "soy", "wheat"],
    hiddenAllergens: ["peanut", "shrimp"],
    dietConflicts: ["halal", "vegetarian", "vegan"],
    signatureQuestion: {
      ko: "소스나 고명에 땅콩·피시소스·새우젓이 들어가나요?",
      en: "Do the sauce or toppings contain peanut, fish sauce, or shrimp paste?",
      ja: "ソースやトッピングにピーナッツ、魚醤、エビペーストが入っていますか？",
      zh: "酱汁或配料中含花生、鱼露或虾酱吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "chinese",
    keywords: ["중식", "중국집", "짜장", "짬뽕", "마라"],
    labelKo: "중식",
    labelEn: "Chinese",
    icon: "🥡",
    typicalAllergens: ["wheat", "soy", "pork", "shrimp", "squid"],
    hiddenAllergens: ["pork", "shrimp", "peanut"],
    dietConflicts: ["halal", "vegetarian", "vegan", "no-pork"],
    signatureQuestion: {
      ko: "튀김 기름과 웍을 해산물·돼지고기 요리와 함께 쓰나요?",
      en: "Are the frying oil and wok shared with seafood or pork dishes?",
      ja: "揚げ油や中華鍋を海鮮・豚肉料理と共用していますか？",
      zh: "炸油和炒锅会与海鲜或猪肉菜品共用吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "bunsik",
    keywords: ["분식", "김밥", "떡볶이", "라면", "튀김"],
    labelKo: "분식",
    labelEn: "Korean street food",
    icon: "🍢",
    typicalAllergens: ["wheat", "egg", "soy", "squid", "shrimp"],
    hiddenAllergens: ["egg", "squid", "shrimp"],
    dietConflicts: ["halal", "vegan"],
    signatureQuestion: {
      ko: "어묵·튀김을 같은 기름에서 조리하나요?",
      en: "Are the fish cakes and fried items cooked in the same oil?",
      ja: "練り物と揚げ物は同じ油で調理しますか？",
      zh: "鱼糕和其他油炸食品会使用同一锅油吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "western",
    keywords: ["양식", "파스타", "스테이크", "피자", "이탈리아"],
    labelKo: "양식",
    labelEn: "Western",
    icon: "🍝",
    typicalAllergens: ["wheat", "milk", "egg", "beef"],
    hiddenAllergens: ["milk", "walnut"],
    dietConflicts: ["halal", "vegan"],
    signatureQuestion: {
      ko: "소스에 생크림·버터·치즈가 들어가나요?",
      en: "Do the sauces contain cream, butter, or cheese?",
      ja: "ソースに生クリーム、バター、チーズが入っていますか？",
      zh: "酱汁中含淡奶油、黄油或奶酪吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "japanese",
    keywords: ["일식", "돈까스", "돈카츠", "초밥", "스시", "우동", "라멘"],
    labelKo: "일식",
    labelEn: "Japanese",
    icon: "🍱",
    typicalAllergens: ["wheat", "egg", "soy", "shrimp", "crab", "squid", "mackerel"],
    hiddenAllergens: ["wheat", "egg", "mackerel"],
    dietConflicts: ["halal", "vegetarian", "vegan", "no-pork"],
    signatureQuestion: {
      ko: "튀김옷과 간장에 밀이 들어가나요?",
      en: "Do the batter and soy sauce contain wheat?",
      ja: "衣や醤油に小麦が含まれていますか？",
      zh: "面衣和酱油中含小麦吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "chicken",
    keywords: ["치킨", "닭", "찜닭", "닭갈비"],
    labelKo: "치킨·닭요리",
    labelEn: "Chicken",
    icon: "🍗",
    typicalAllergens: ["chicken", "wheat", "soy", "egg"],
    hiddenAllergens: ["egg", "milk"],
    dietConflicts: ["halal", "vegetarian", "vegan"],
    signatureQuestion: {
      ko: "튀김 반죽에 우유나 계란이 들어가나요?",
      en: "Does the batter contain milk or egg?",
      ja: "衣に牛乳や卵が入っていますか？",
      zh: "面糊中含牛奶或鸡蛋吗？",
    },
    signatureResponseMode: "yes-no",
  },
  {
    id: "korean-general",
    keywords: ["한식", "백반", "비빔밥", "찌개", "구이"],
    labelKo: "한식",
    labelEn: "Korean",
    icon: "🍚",
    typicalAllergens: ["soy", "wheat", "egg"],
    hiddenAllergens: ["soy", "wheat"],
    dietConflicts: ["halal", "vegan"],
    signatureQuestion: {
      ko: "간장·고추장·된장 중 어떤 장을 쓰나요?",
      en: "Which fermented paste do you use — soy sauce, gochujang, or doenjang?",
      ja: "醤油・コチュジャン・テンジャンのどれを使いますか？",
      zh: "使用酱油、辣椒酱还是大酱？",
    },
    signatureResponseMode: "open",
  },
];

/**
 * 체인 브랜드별 성분 정보.
 *
 * 본사 공개 자료가 확보된 경우에만 브랜드 참고 정보로 사용한다.
 * 지점별 현재 판매 여부·레시피 변경·교차접촉은 별도 확인 대상이다.
 *
 * `dataStatus`가 `needs-curation`인 항목은 브랜드 감지만 되고 성분표는 아직 등록되지 않은 상태다.
 * 실제 성분표를 옮겨 적기 전에는 절대 `published`로 올리지 않는다.
 */
export type ChainDataStatus = "published" | "needs-curation";

export interface ChainAllergenRecord {
  brand: string;
  aliases: string[];
  dataStatus: ChainDataStatus;
  /** dataStatus가 published일 때만 신뢰한다. */
  allergens: Allergen[];
  /** 본사 공개 자료의 출처와 기준일. */
  sourceLabel: string;
  dataAsOf?: string;
}

export const CHAIN_ALLERGEN_RECORDS: ChainAllergenRecord[] = [
  { brand: "아티제", aliases: ["artisee", "아티제"], dataStatus: "needs-curation", allergens: [], sourceLabel: "본사 알레르기 성분표 미등록" },
  { brand: "코지하우스", aliases: ["코지하우스"], dataStatus: "needs-curation", allergens: [], sourceLabel: "본사 알레르기 성분표 미등록" },
  { brand: "보승회관", aliases: ["보승회관"], dataStatus: "needs-curation", allergens: [], sourceLabel: "본사 알레르기 성분표 미등록" },
  { brand: "강다짐", aliases: ["강다짐"], dataStatus: "needs-curation", allergens: [], sourceLabel: "본사 알레르기 성분표 미등록" },
];

export const CHAIN_RECORD_BY_ALIAS = new Map(
  CHAIN_ALLERGEN_RECORDS.flatMap((record) => record.aliases.map((alias) => [alias.toLowerCase(), record] as const)),
);
