import type { Allergen, FoodAllergenGroupId, MajorFoodSubgroupId } from "@/lib/types";

export interface FoodAllergenSourceDefinition {
  id: string;
  group: FoodAllergenGroupId;
  subgroup?: MajorFoodSubgroupId;
  labelKo: string;
  labelEn: string;
  icon: string;
  aliasesKo: string[];
  commonNames: string[];
  officialAllergen?: Allergen;
  iuisNames?: string[];
}

export const FOOD_ALLERGEN_GROUPS: { id: FoodAllergenGroupId; label: string; icon: string; description: string }[] = [
  { id: "nuts-seeds", label: "견과·씨앗", icon: "🌰", description: "잣·아몬드·캐슈 등" },
  { id: "legumes", label: "콩류", icon: "🫘", description: "대두·완두·렌틸 등" },
  { id: "grains", label: "곡류", icon: "🌾", description: "밀·메밀·보리 등" },
  { id: "fruit-vegetable", label: "과일·채소", icon: "🍎", description: "복숭아·키위·사과 등" },
];

export const MAJOR_FOOD_SUBGROUPS: { id: MajorFoodSubgroupId; label: string; icon: string; description: string }[] = [
  { id: "eggs-dairy", label: "난류·유제품", icon: "🥚", description: "달걀·우유·치즈" },
  { id: "fish-crustacean", label: "생선·갑각류", icon: "🦐", description: "고등어·게·새우" },
  { id: "meat", label: "육류", icon: "🥩", description: "돼지·닭·소" },
  { id: "mollusk-shellfish", label: "오징어·조개류", icon: "🐚", description: "굴·홍합·전복" },
  { id: "other", label: "기타", icon: "⚗️", description: "아황산류" },
];

export const MAJOR_FOOD_SUBGROUP_BY_ALLERGEN: Partial<Record<Allergen, MajorFoodSubgroupId>> = {
  egg: "eggs-dairy",
  milk: "eggs-dairy",
  mackerel: "fish-crustacean",
  crab: "fish-crustacean",
  shrimp: "fish-crustacean",
  pork: "meat",
  chicken: "meat",
  beef: "meat",
  squid: "mollusk-shellfish",
  shellfish: "mollusk-shellfish",
  sulfites: "other",
};

// Common 값은 사용자가 제공한 WHO/IUIS joint table의 식품 노출(Exposure=1) 명칭과 일치시킨다.
export const FOOD_ALLERGEN_SOURCE_DEFINITIONS: FoodAllergenSourceDefinition[] = [
  { id: "pine-nut", group: "nuts-seeds", labelKo: "잣", labelEn: "Pine nut", icon: "🌲", aliasesKo: ["잣", "송자", "솔방울씨"], commonNames: ["Korean pine", "Stone pine", "Yunnan pine"], officialAllergen: "pine-nut" },
  { id: "peanut", group: "nuts-seeds", labelKo: "땅콩", labelEn: "Peanut", icon: "🥜", aliasesKo: ["땅콩", "피넛"], commonNames: ["Peanut, groundnut"], officialAllergen: "peanut" },
  { id: "almond", group: "nuts-seeds", labelKo: "아몬드", labelEn: "Almond", icon: "🌰", aliasesKo: ["아몬드"], commonNames: ["Almond"] },
  { id: "walnut", group: "nuts-seeds", labelKo: "호두", labelEn: "Walnut", icon: "🌰", aliasesKo: ["호두", "월넛"], commonNames: ["English walnut", "Black walnut"], officialAllergen: "walnut" },
  { id: "cashew", group: "nuts-seeds", labelKo: "캐슈넛", labelEn: "Cashew", icon: "🌰", aliasesKo: ["캐슈", "캐슈넛"], commonNames: ["Cashew"] },
  { id: "pistachio", group: "nuts-seeds", labelKo: "피스타치오", labelEn: "Pistachio", icon: "🌰", aliasesKo: ["피스타치오"], commonNames: ["Pistachio"] },
  { id: "pecan", group: "nuts-seeds", labelKo: "피칸", labelEn: "Pecan", icon: "🌰", aliasesKo: ["피칸"], commonNames: ["Pecan"] },
  { id: "hazelnut", group: "nuts-seeds", labelKo: "헤이즐넛", labelEn: "Hazelnut", icon: "🌰", aliasesKo: ["헤이즐넛", "개암"], commonNames: ["Hazelnut"] },
  { id: "macadamia", group: "nuts-seeds", labelKo: "마카다미아", labelEn: "Macadamia", icon: "🌰", aliasesKo: ["마카다미아"], commonNames: ["Macadamia"] },
  { id: "brazil-nut", group: "nuts-seeds", labelKo: "브라질너트", labelEn: "Brazil nut", icon: "🌰", aliasesKo: ["브라질너트", "브라질넛"], commonNames: ["Brazil nut"] },
  { id: "chestnut", group: "nuts-seeds", labelKo: "밤", labelEn: "Chestnut", icon: "🌰", aliasesKo: ["밤", "체스트넛"], commonNames: ["Chestnut"] },
  { id: "sesame", group: "nuts-seeds", labelKo: "참깨", labelEn: "Sesame", icon: "🌱", aliasesKo: ["참깨", "깨", "세서미"], commonNames: ["Sesame"] },
  { id: "sunflower-seed", group: "nuts-seeds", labelKo: "해바라기씨", labelEn: "Sunflower seed", icon: "🌻", aliasesKo: ["해바라기씨"], commonNames: ["Sunflower"] },
  { id: "flaxseed", group: "nuts-seeds", labelKo: "아마씨", labelEn: "Flaxseed", icon: "🌱", aliasesKo: ["아마씨", "플랙시드"], commonNames: ["Flaxseed"] },

  { id: "soybean", group: "legumes", labelKo: "대두", labelEn: "Soybean", icon: "🫘", aliasesKo: ["대두", "콩", "두부", "간장", "된장"], commonNames: ["Soybean"], officialAllergen: "soy" },
  { id: "pea", group: "legumes", labelKo: "완두", labelEn: "Pea", icon: "🫛", aliasesKo: ["완두", "완두콩"], commonNames: ["Pea"] },
  { id: "lentil", group: "legumes", labelKo: "렌틸", labelEn: "Lentil", icon: "🫘", aliasesKo: ["렌틸", "렌즈콩"], commonNames: ["Lentil"] },
  { id: "chickpea", group: "legumes", labelKo: "병아리콩", labelEn: "Chickpea", icon: "🫘", aliasesKo: ["병아리콩", "칙피"], commonNames: ["Chickpea"] },
  { id: "mung-bean", group: "legumes", labelKo: "녹두", labelEn: "Mung bean", icon: "🫘", aliasesKo: ["녹두"], commonNames: ["Mung bean"] },
  { id: "green-bean", group: "legumes", labelKo: "그린빈", labelEn: "Green bean", icon: "🫛", aliasesKo: ["그린빈", "껍질콩"], commonNames: ["Green bean/French bean"] },

  { id: "wheat", group: "grains", labelKo: "밀", labelEn: "Wheat", icon: "🌾", aliasesKo: ["밀", "밀가루"], commonNames: ["Wheat"], officialAllergen: "wheat" },
  { id: "durum-wheat", group: "grains", labelKo: "듀럼밀", labelEn: "Durum wheat", icon: "🌾", aliasesKo: ["듀럼밀", "세몰리나"], commonNames: ["Durum wheat"], officialAllergen: "wheat" },
  { id: "buckwheat", group: "grains", labelKo: "메밀", labelEn: "Buckwheat", icon: "🌾", aliasesKo: ["메밀", "소바"], commonNames: ["Common buckwheat"], officialAllergen: "buckwheat" },
  { id: "tartary-buckwheat", group: "grains", labelKo: "쓴메밀", labelEn: "Tartary buckwheat", icon: "🌾", aliasesKo: ["쓴메밀", "타타리메밀"], commonNames: ["Tartarian buckwheat"], officialAllergen: "buckwheat" },
  { id: "barley", group: "grains", labelKo: "보리", labelEn: "Barley", icon: "🌾", aliasesKo: ["보리", "맥아"], commonNames: ["Barley"] },
  { id: "rye", group: "grains", labelKo: "호밀", labelEn: "Rye", icon: "🌾", aliasesKo: ["호밀"], commonNames: ["Rye"] },
  { id: "maize", group: "grains", labelKo: "옥수수", labelEn: "Maize", icon: "🌽", aliasesKo: ["옥수수", "콘"], commonNames: ["Maize"] },

  { id: "peach", group: "fruit-vegetable", labelKo: "복숭아", labelEn: "Peach", icon: "🍑", aliasesKo: ["복숭아", "피치"], commonNames: ["Peach"], officialAllergen: "peach" },
  { id: "tomato", group: "fruit-vegetable", labelKo: "토마토", labelEn: "Tomato", icon: "🍅", aliasesKo: ["토마토"], commonNames: ["Tomato"], officialAllergen: "tomato" },
  { id: "apple", group: "fruit-vegetable", labelKo: "사과", labelEn: "Apple", icon: "🍎", aliasesKo: ["사과", "애플"], commonNames: ["Apple"] },
  { id: "apricot", group: "fruit-vegetable", labelKo: "살구", labelEn: "Apricot", icon: "🍑", aliasesKo: ["살구"], commonNames: ["Apricot"] },
  { id: "avocado", group: "fruit-vegetable", labelKo: "아보카도", labelEn: "Avocado", icon: "🥑", aliasesKo: ["아보카도"], commonNames: ["Avocado"] },
  { id: "banana", group: "fruit-vegetable", labelKo: "바나나", labelEn: "Banana", icon: "🍌", aliasesKo: ["바나나"], commonNames: ["Banana"] },
  { id: "green-kiwi", group: "fruit-vegetable", labelKo: "그린키위", labelEn: "Green kiwi", icon: "🥝", aliasesKo: ["그린키위", "키위"], commonNames: ["Green kiwi fruit"] },
  { id: "gold-kiwi", group: "fruit-vegetable", labelKo: "골드키위", labelEn: "Gold kiwi", icon: "🥝", aliasesKo: ["골드키위", "황금키위"], commonNames: ["Gold kiwi fruit"] },
  { id: "pear", group: "fruit-vegetable", labelKo: "배", labelEn: "Pear", icon: "🍐", aliasesKo: ["배", "서양배"], commonNames: ["Pear"] },
  { id: "sweet-cherry", group: "fruit-vegetable", labelKo: "체리", labelEn: "Sweet cherry", icon: "🍒", aliasesKo: ["체리", "양앵두"], commonNames: ["Sweet cherry"] },
  { id: "mango", group: "fruit-vegetable", labelKo: "망고", labelEn: "Mango", icon: "🥭", aliasesKo: ["망고"], commonNames: ["Mango"] },
  { id: "melon", group: "fruit-vegetable", labelKo: "멜론", labelEn: "Melon", icon: "🍈", aliasesKo: ["멜론", "메론"], commonNames: ["Melon"] },

  // 식약처 공식 분류를 실제로 먹는 재료명까지 내려서 선택한다. 파생 식품도 부모 공식 분류 보호를 항상 유지한다.
  { id: "all-egg", group: "major-foods", subgroup: "eggs-dairy", labelKo: "난류 전체", labelEn: "All eggs", icon: "🥚", aliasesKo: ["난류", "계란", "달걀"], commonNames: [], officialAllergen: "egg" },
  { id: "chicken-egg", group: "major-foods", subgroup: "eggs-dairy", labelKo: "달걀", labelEn: "Chicken egg", icon: "🥚", aliasesKo: ["달걀", "계란", "난백", "난황"], commonNames: ["Chicken"], officialAllergen: "egg", iuisNames: ["Gal d 1", "Gal d 2", "Gal d 3", "Gal d 4", "Gal d 6"] },
  { id: "quail-egg", group: "major-foods", subgroup: "eggs-dairy", labelKo: "메추리알", labelEn: "Quail egg", icon: "🥚", aliasesKo: ["메추리알", "메추리 난류"], commonNames: [], officialAllergen: "egg" },
  { id: "duck-egg", group: "major-foods", subgroup: "eggs-dairy", labelKo: "오리알", labelEn: "Duck egg", icon: "🥚", aliasesKo: ["오리알", "오리 난류"], commonNames: [], officialAllergen: "egg" },
  { id: "all-milk", group: "major-foods", subgroup: "eggs-dairy", labelKo: "유제품 전체", labelEn: "All dairy", icon: "🥛", aliasesKo: ["우유", "유제품", "유단백"], commonNames: [], officialAllergen: "milk" },
  { id: "cows-milk", group: "major-foods", subgroup: "eggs-dairy", labelKo: "우유", labelEn: "Cow's milk", icon: "🥛", aliasesKo: ["우유", "소젖"], commonNames: ["Domestic cattle"], officialAllergen: "milk", iuisNames: ["Bos d 4", "Bos d 5", "Bos d 7", "Bos d 8", "Bos d 9", "Bos d 10", "Bos d 11", "Bos d 12"] },
  { id: "goats-milk", group: "major-foods", subgroup: "eggs-dairy", labelKo: "산양유", labelEn: "Goat's milk", icon: "🥛", aliasesKo: ["산양유", "염소젖", "염소유"], commonNames: [], officialAllergen: "milk" },
  { id: "cheese", group: "major-foods", subgroup: "eggs-dairy", labelKo: "치즈", labelEn: "Cheese", icon: "🧀", aliasesKo: ["치즈", "모차렐라", "체다", "파마산"], commonNames: [], officialAllergen: "milk" },
  { id: "butter", group: "major-foods", subgroup: "eggs-dairy", labelKo: "버터", labelEn: "Butter", icon: "🧈", aliasesKo: ["버터", "가염버터", "무염버터"], commonNames: [], officialAllergen: "milk" },
  { id: "yogurt", group: "major-foods", subgroup: "eggs-dairy", labelKo: "요거트", labelEn: "Yogurt", icon: "🥣", aliasesKo: ["요거트", "요구르트", "발효유"], commonNames: [], officialAllergen: "milk" },
  { id: "cream", group: "major-foods", subgroup: "eggs-dairy", labelKo: "크림", labelEn: "Dairy cream", icon: "🍦", aliasesKo: ["생크림", "휘핑크림", "크림"], commonNames: [], officialAllergen: "milk" },

  { id: "all-mackerel", group: "major-foods", subgroup: "fish-crustacean", labelKo: "고등어 전체", labelEn: "All mackerel", icon: "🐟", aliasesKo: ["고등어", "고등어류"], commonNames: [], officialAllergen: "mackerel" },
  { id: "atlantic-mackerel", group: "major-foods", subgroup: "fish-crustacean", labelKo: "대서양고등어", labelEn: "Atlantic mackerel", icon: "🐟", aliasesKo: ["대서양고등어", "노르웨이고등어"], commonNames: ["Atlantic mackerel"], officialAllergen: "mackerel" },
  { id: "indian-mackerel", group: "major-foods", subgroup: "fish-crustacean", labelKo: "인도고등어", labelEn: "Indian mackerel", icon: "🐟", aliasesKo: ["인도고등어"], commonNames: ["Indian mackerel"], officialAllergen: "mackerel" },
  { id: "all-crab", group: "major-foods", subgroup: "fish-crustacean", labelKo: "게 전체", labelEn: "All crab", icon: "🦀", aliasesKo: ["게", "게류", "갑각류"], commonNames: [], officialAllergen: "crab" },
  { id: "gazami-crab", group: "major-foods", subgroup: "fish-crustacean", labelKo: "꽃게", labelEn: "Gazami crab", icon: "🦀", aliasesKo: ["꽃게", "청게"], commonNames: ["Gazami crab"], officialAllergen: "crab" },
  { id: "snow-crab", group: "major-foods", subgroup: "fish-crustacean", labelKo: "대게", labelEn: "Snow crab", icon: "🦀", aliasesKo: ["대게", "홍게"], commonNames: [], officialAllergen: "crab" },
  { id: "king-crab", group: "major-foods", subgroup: "fish-crustacean", labelKo: "킹크랩", labelEn: "King crab", icon: "🦀", aliasesKo: ["킹크랩", "왕게"], commonNames: [], officialAllergen: "crab" },
  { id: "all-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "새우 전체", labelEn: "All shrimp", icon: "🦐", aliasesKo: ["새우", "새우류", "갑각류"], commonNames: [], officialAllergen: "shrimp" },
  { id: "whiteleg-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "흰다리새우", labelEn: "Whiteleg shrimp", icon: "🦐", aliasesKo: ["흰다리새우", "왕새우"], commonNames: ["White shrimp"], officialAllergen: "shrimp" },
  { id: "black-tiger-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "블랙타이거새우", labelEn: "Black tiger shrimp", icon: "🦐", aliasesKo: ["블랙타이거", "블랙타이거새우"], commonNames: ["Black tiger shrimp"], officialAllergen: "shrimp" },
  { id: "brown-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "갈색새우", labelEn: "Brown shrimp", icon: "🦐", aliasesKo: ["갈색새우", "브라운쉬림프"], commonNames: ["Brown shrimp"], officialAllergen: "shrimp" },
  { id: "dried-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "건새우", labelEn: "Dried shrimp", icon: "🦐", aliasesKo: ["건새우", "마른새우"], commonNames: [], officialAllergen: "shrimp" },
  { id: "salted-shrimp", group: "major-foods", subgroup: "fish-crustacean", labelKo: "새우젓", labelEn: "Salted shrimp", icon: "🦐", aliasesKo: ["새우젓", "젓새우"], commonNames: [], officialAllergen: "shrimp" },

  { id: "all-pork", group: "major-foods", subgroup: "meat", labelKo: "돼지고기 전체", labelEn: "All pork", icon: "🐖", aliasesKo: ["돼지고기", "돈육"], commonNames: [], officialAllergen: "pork" },
  { id: "pork-meat", group: "major-foods", subgroup: "meat", labelKo: "돼지고기", labelEn: "Pork", icon: "🐖", aliasesKo: ["돼지고기", "돈육", "삼겹살", "목살"], commonNames: ["Domestic pig"], officialAllergen: "pork" },
  { id: "ham", group: "major-foods", subgroup: "meat", labelKo: "햄", labelEn: "Ham", icon: "🍖", aliasesKo: ["햄", "스팸", "런천미트"], commonNames: [], officialAllergen: "pork" },
  { id: "bacon", group: "major-foods", subgroup: "meat", labelKo: "베이컨", labelEn: "Bacon", icon: "🥓", aliasesKo: ["베이컨"], commonNames: [], officialAllergen: "pork" },
  { id: "all-chicken", group: "major-foods", subgroup: "meat", labelKo: "닭고기 전체", labelEn: "All chicken", icon: "🐔", aliasesKo: ["닭고기", "계육", "치킨"], commonNames: [], officialAllergen: "chicken" },
  { id: "chicken-meat", group: "major-foods", subgroup: "meat", labelKo: "닭고기", labelEn: "Chicken meat", icon: "🐔", aliasesKo: ["닭고기", "계육", "치킨"], commonNames: ["Chicken"], officialAllergen: "chicken", iuisNames: ["Gal d 5", "Gal d 7", "Gal d 8", "Gal d 9", "Gal d 10"] },
  { id: "all-beef", group: "major-foods", subgroup: "meat", labelKo: "쇠고기 전체", labelEn: "All beef", icon: "🐄", aliasesKo: ["소고기", "쇠고기", "우육"], commonNames: [], officialAllergen: "beef" },
  { id: "beef-meat", group: "major-foods", subgroup: "meat", labelKo: "쇠고기", labelEn: "Beef", icon: "🐄", aliasesKo: ["소고기", "쇠고기", "우육"], commonNames: ["Domestic cattle"], officialAllergen: "beef", iuisNames: ["Bos d 6", "Bos d 13"] },

  { id: "all-squid", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "오징어 전체", labelEn: "All squid", icon: "🦑", aliasesKo: ["오징어", "오징어류"], commonNames: [], officialAllergen: "squid" },
  { id: "japanese-flying-squid", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "오징어", labelEn: "Japanese flying squid", icon: "🦑", aliasesKo: ["오징어", "살오징어"], commonNames: ["Japanese flying squid"], officialAllergen: "squid" },
  { id: "spear-squid", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "한치", labelEn: "Spear squid", icon: "🦑", aliasesKo: ["한치", "창오징어"], commonNames: [], officialAllergen: "squid" },
  { id: "all-shellfish", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "조개류 전체", labelEn: "All shellfish", icon: "🐚", aliasesKo: ["조개", "조개류", "패류"], commonNames: [], officialAllergen: "shellfish" },
  { id: "oyster", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "굴", labelEn: "Oyster", icon: "🦪", aliasesKo: ["굴", "석화"], commonNames: ["Pacific oyster"], officialAllergen: "shellfish" },
  { id: "abalone", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "전복", labelEn: "Abalone", icon: "🐚", aliasesKo: ["전복"], commonNames: ["Perlemoen abalone"], officialAllergen: "shellfish" },
  { id: "mussel", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "홍합", labelEn: "Mussel", icon: "🐚", aliasesKo: ["홍합", "담치"], commonNames: [], officialAllergen: "shellfish" },
  { id: "clam", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "바지락", labelEn: "Clam", icon: "🐚", aliasesKo: ["바지락", "조개"], commonNames: [], officialAllergen: "shellfish" },
  { id: "scallop", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "가리비", labelEn: "Scallop", icon: "🐚", aliasesKo: ["가리비"], commonNames: [], officialAllergen: "shellfish" },
  { id: "cockle", group: "major-foods", subgroup: "mollusk-shellfish", labelKo: "꼬막", labelEn: "Cockle", icon: "🐚", aliasesKo: ["꼬막"], commonNames: [], officialAllergen: "shellfish" },
];
