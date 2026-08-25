import { ALLERGEN_BY_ID } from "@/data/allergens";
import { FOOD_ALLERGEN_BY_ID } from "@/data/food-allergens";
import type { PlaceRiskAssessment } from "@/lib/cuisine-risk";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { Allergen, Diet, FoodReferenceRegion, JudgedMenu, LocalizedText, MenuCultureGuide, MenuItem, Profile, StaffQuestionResponseMode } from "@/lib/types";

const dietLabels: Record<Diet, LocalizedText> = {
  halal: { ko: "할랄", en: "halal", ja: "ハラール", zh: "清真" },
  vegetarian: { ko: "채식", en: "vegetarian", ja: "ベジタリアン", zh: "素食" },
  vegan: { ko: "비건", en: "vegan", ja: "ヴィーガン", zh: "纯素" },
  "no-pork": { ko: "돼지고기 제외", en: "no pork", ja: "豚肉なし", zh: "不含猪肉" },
  "no-beef": { ko: "소고기 제외", en: "no beef", ja: "牛肉なし", zh: "不含牛肉" },
};

const allergenTravelerLabels: Record<Allergen, { ja: string; zh: string }> = {
  egg: { ja: "卵", zh: "鸡蛋" }, milk: { ja: "牛乳", zh: "牛奶" }, buckwheat: { ja: "そば", zh: "荞麦" },
  peanut: { ja: "ピーナッツ", zh: "花生" }, soy: { ja: "大豆", zh: "大豆" }, wheat: { ja: "小麦", zh: "小麦" },
  mackerel: { ja: "サバ", zh: "鲭鱼" }, crab: { ja: "カニ", zh: "螃蟹" }, shrimp: { ja: "エビ", zh: "虾" },
  pork: { ja: "豚肉", zh: "猪肉" }, peach: { ja: "桃", zh: "桃" }, tomato: { ja: "トマト", zh: "番茄" },
  sulfites: { ja: "亜硫酸塩", zh: "亚硫酸盐" }, walnut: { ja: "クルミ", zh: "核桃" }, chicken: { ja: "鶏肉", zh: "鸡肉" },
  beef: { ja: "牛肉", zh: "牛肉" }, squid: { ja: "イカ", zh: "鱿鱼" }, shellfish: { ja: "貝類", zh: "贝类" },
  "pine-nut": { ja: "松の実", zh: "松子" },
};

const genericCultureGuide: MenuCultureGuide = {
  taste: { ko: "양념과 조리법에 따라 담백함부터 진한 감칠맛까지 달라져요", en: "Flavor can range from mild to deeply savory depending on the seasoning", ja: "味付けと調理法により、あっさり味から濃い旨味まで変わります", zh: "味道会随调味和做法从清淡到浓郁鲜香不等" },
  texture: { ko: "주재료와 조리법에 따라 식감이 달라지는 메뉴예요", en: "Texture varies with the main ingredient and cooking method", ja: "主な材料と調理法によって食感が変わります", zh: "口感会随主料和烹饪方式变化" },
  similarTo: { ko: "한국식 양념과 곁들임으로 즐기는 현지 메뉴", en: "A local dish shaped by Korean seasoning and side dishes", ja: "韓国式の味付けと付け合わせで楽しむ現地料理", zh: "搭配韩式调味与小菜享用的当地料理" },
  howToEat: [{ ko: "처음에는 양념을 더하지 말고 한입 맛본 뒤, 함께 나온 반찬을 번갈아 먹어보세요.", en: "Try one bite before adding seasoning, then alternate with the side dishes.", ja: "まず味を足さずに一口試し、付け合わせを交互に食べてみてください。", zh: "先不加调料尝一口，再搭配小菜交替食用。" }],
  pairing: { ko: "흰쌀밥과 기본 반찬", en: "Steamed rice and the accompanying side dishes", ja: "白ご飯と付け合わせ", zh: "米饭和随餐小菜" },
};

const fallbackCultureGuides: { keywords: string[]; guide: MenuCultureGuide }[] = [
  {
    keywords: ["떡볶", "닭발", "불닭", "마라"],
    guide: {
      taste: { ko: "고추 양념의 매운맛과 단짠 감칠맛", en: "Chili heat with sweet-salty savory seasoning", ja: "唐辛子の辛さと甘じょっぱい旨味", zh: "辣椒辣味与甜咸鲜香" },
      texture: { ko: "주재료에 양념이 진하게 배어 있어요", en: "The main ingredient is heavily coated in seasoning", ja: "主な具材に濃い味付けが絡みます", zh: "主料裹着浓郁调味" },
      similarTo: { ko: "진한 한국식 칠리 소스로 조리한 매운 메뉴", en: "A spicy dish cooked in a bold Korean-style chili sauce", ja: "濃い韓国式チリソースで調理した辛い料理", zh: "用浓郁韩式辣酱烹制的辣味料理" },
      howToEat: [{ ko: "작은 한입으로 맵기를 먼저 확인하고 밥·달걀·치즈 같은 순한 곁들임과 먹어요.", en: "Test the heat with a small bite and pair it with mild sides such as rice, egg, or cheese.", ja: "小さな一口で辛さを確かめ、ご飯・卵・チーズなどと一緒に食べます。", zh: "先小口确认辣度，再配米饭、鸡蛋或奶酪等温和食物。" }],
      pairing: { ko: "주먹밥, 달걀찜 또는 달콤한 치킨", en: "Rice balls, steamed egg, or sweet-glazed chicken", ja: "おにぎり、ケランチム、甘いたれのチキン", zh: "饭团、蒸蛋或甜味炸鸡" },
    },
  },
  {
    keywords: ["찌개", "국", "탕", "전골", "스튜", "soup", "stew"],
    guide: {
      taste: { ko: "뜨거운 국물에 재료의 감칠맛이 어우러져요", en: "A hot broth brings together the savory flavors of its ingredients", ja: "熱いスープに具材の旨味が溶け合います", zh: "热汤融合了各种食材的鲜味" },
      texture: { ko: "부드럽게 익은 건더기와 따뜻한 국물", en: "Tender simmered ingredients in warm broth", ja: "柔らかく煮えた具材と温かいスープ", zh: "软烂食材与温热汤汁" },
      similarTo: { ko: "밥과 함께 먹는 건더기 많은 한국식 수프", en: "A hearty Korean soup or stew eaten with rice", ja: "ご飯と一緒に食べる具だくさんの韓国式スープ", zh: "配米饭吃的料多韩式汤锅" },
      howToEat: [{ ko: "국물이 뜨거우니 앞접시에 조금씩 덜어 밥과 번갈아 먹어요.", en: "The broth can be very hot; ladle a little into your bowl and alternate with rice.", ja: "熱いので少しずつ取り分け、ご飯と交互に食べます。", zh: "汤可能很烫，可少量盛出并与米饭交替食用。" }],
      pairing: { ko: "흰쌀밥과 김치", en: "Steamed rice and kimchi", ja: "白ご飯とキムチ", zh: "米饭和泡菜" },
    },
  },
  {
    keywords: ["면", "국수", "라면", "우동", "냉면", "파스타", "noodle", "pasta"],
    guide: {
      taste: { ko: "국물이나 소스가 면에 배어 조리법에 따라 맛이 달라져요", en: "The noodles take on the flavor of their broth or sauce", ja: "スープやソースの味が麺に絡みます", zh: "面条吸收汤底或酱汁的味道" },
      texture: { ko: "젓가락으로 집기 좋은 탄력 있는 면", en: "Springy noodles designed to be lifted with chopsticks", ja: "箸で食べやすい弾力のある麺", zh: "适合用筷子夹起的筋道面条" },
      similarTo: { ko: "한국식 국물이나 양념을 더한 면 요리", en: "A noodle dish built around Korean-style broth or seasoning", ja: "韓国式スープや味付けの麺料理", zh: "以韩式汤底或调味为主的面食" },
      howToEat: [{ ko: "먼저 면을 조금 맛보고, 국물이나 소스는 필요한 만큼만 함께 먹어요.", en: "Taste the noodles first, then add as much broth or sauce as you prefer.", ja: "まず麺を味わい、スープやソースは好みの量で食べます。", zh: "先尝面条，再按喜好搭配汤汁或酱汁。" }],
      pairing: { ko: "단무지, 김치 또는 만두", en: "Pickled radish, kimchi, or dumplings", ja: "たくあん、キムチ、またはマンドゥ", zh: "腌萝卜、泡菜或饺子" },
    },
  },
  {
    keywords: ["치킨", "튀김", "돈가스", "전", "부침", "fried", "fritter"],
    guide: {
      taste: { ko: "고소하고 짭짤한 튀김 풍미", en: "Nutty, salty, and savory fried flavor", ja: "香ばしく塩気のある揚げ物の味", zh: "焦香咸鲜的油炸风味" },
      texture: { ko: "겉은 바삭하고 속은 재료에 따라 부드럽거나 쫄깃해요", en: "Crisp outside with a tender or chewy center", ja: "外はカリッと、中は柔らかいか弾力があります", zh: "外脆，内里柔嫩或有嚼劲" },
      similarTo: { ko: "얇고 바삭한 튀김옷을 즐기는 한국식 튀김 메뉴", en: "A Korean fried dish enjoyed for its crisp coating", ja: "カリッとした衣を楽しむ韓国式の揚げ物", zh: "突出酥脆外衣的韩式炸物" },
      howToEat: [{ ko: "바삭함을 유지하려면 소스를 한꺼번에 붓지 말고 한입씩 찍어 먹어요.", en: "To keep it crisp, dip each bite instead of pouring on all the sauce.", ja: "カリッと感を保つため、たれは一口ずつつけます。", zh: "为保持酥脆，建议逐块蘸酱而不是一次浇上。" }],
      pairing: { ko: "절임무와 탄산음료", en: "Pickled radish and a soft drink", ja: "大根の漬物と炭酸飲料", zh: "腌萝卜和汽水" },
    },
  },
  {
    keywords: ["구이", "갈비", "불고기", "삼겹", "곱창", "족발", "보쌈", "grill", "barbecue", "pork", "beef"],
    guide: {
      taste: { ko: "구운 향과 짭짤한 양념의 진한 감칠맛", en: "Smoky grilled aroma with savory seasoning", ja: "焼いた香りと塩気のある濃い旨味", zh: "烤香与咸鲜调味的浓郁鲜味" },
      texture: { ko: "부위와 익힘 정도에 따라 부드럽거나 쫄깃해요", en: "Tenderness and chew vary by cut and doneness", ja: "部位と焼き加減により柔らかさや弾力が変わります", zh: "口感随部位和熟度从嫩到有嚼劲不等" },
      similarTo: { ko: "반찬과 쌈을 곁들이는 한국식 바비큐 메뉴", en: "Korean-style barbecue served with wraps and side dishes", ja: "葉野菜とおかずを添える韓国式BBQ", zh: "搭配菜包和小菜的韩式烧烤" },
      howToEat: [{ ko: "직원이 익었다고 안내한 고기를 쌈장·마늘과 함께 채소에 싸 먹어요.", en: "Wrap fully cooked meat with greens, garlic, and a little ssamjang.", ja: "焼けた肉を葉野菜、にんにく、サムジャンと包みます。", zh: "把熟肉、蒜和少量包饭酱用菜叶包着吃。" }],
      pairing: { ko: "상추쌈과 마무리 볶음밥", en: "Lettuce wraps and fried rice to finish", ja: "葉野菜と締めの炒飯", zh: "生菜包和最后的炒饭" },
    },
  },
  {
    keywords: ["밥", "덮밥", "비빔", "국밥", "죽", "rice", "porridge"],
    guide: {
      taste: { ko: "밥이 양념과 토핑의 맛을 부드럽게 받쳐줘요", en: "Rice softens and carries the flavors of the toppings and sauce", ja: "ご飯が具材とたれの味をやさしくまとめます", zh: "米饭柔和地承接配料和酱汁的味道" },
      texture: { ko: "부드러운 밥에 다양한 토핑의 식감이 더해져요", en: "Soft rice with contrasting textures from the toppings", ja: "柔らかなご飯にさまざまな具材の食感", zh: "软米饭搭配多种配料口感" },
      similarTo: { ko: "여러 반찬과 토핑을 한 그릇에 즐기는 라이스 볼", en: "A rice bowl that brings toppings and side-dish flavors together", ja: "具材とおかずの味を一杯で楽しむライスボウル", zh: "一碗汇集多种配料和小菜风味的盖饭" },
      howToEat: [{ ko: "비빔 메뉴는 양념을 조금씩 넣어 섞고, 덮밥은 토핑과 밥을 한입에 먹어요.", en: "For mixed rice, add sauce gradually; for rice bowls, take toppings and rice together.", ja: "ビビンバはたれを少しずつ混ぜ、丼は具とご飯を一緒に食べます。", zh: "拌饭逐渐加酱拌匀，盖饭则配料和米饭一起吃。" }],
      pairing: { ko: "국물과 김치", en: "Soup and kimchi", ja: "スープとキムチ", zh: "汤和泡菜" },
    },
  },
];

export function fallbackCultureGuideForMenu(menu: Pick<MenuItem, "name" | "nameEn" | "category">): MenuCultureGuide {
  const searchable = `${menu.name} ${menu.nameEn} ${menu.category}`.toLocaleLowerCase();
  return fallbackCultureGuides.find((candidate) => candidate.keywords.some((keyword) => searchable.includes(keyword)))?.guide
    ?? genericCultureGuide;
}

export interface StaffCommunication {
  titleKo: string;
  titleEn: string;
  conditionKo: string;
  conditionEn: string;
  titleJa: string;
  titleZh: string;
  conditionJa: string;
  conditionZh: string;
  questions: StaffQuestion[];
  questionsKo: string[];
  questionsEn: string[];
  questionsJa: string[];
  questionsZh: string[];
  cautionKo: string;
  cautionEn: string;
  cautionJa: string;
  cautionZh: string;
}

export interface StaffQuestion {
  id: string;
  ko: string;
  en: string;
  ja: string;
  zh: string;
  responseMode: StaffQuestionResponseMode;
}

export function menuCultureGuide(menu: MenuItem): MenuCultureGuide {
  return menu.cultureGuide ?? fallbackCultureGuideForMenu(menu);
}

export function comparisonRegionForLanguage(language: Profile["language"]): FoodReferenceRegion {
  if (language === "ja") return "jp";
  if (language === "zh") return "cn";
  if (language === "en") return "us";
  return "global";
}

export function menuComparison(guide: MenuCultureGuide, language: Profile["language"]): string {
  const region = comparisonRegionForLanguage(language);
  return localized(guide.similarToByRegion?.[region] ?? guide.similarTo, language);
}

/**
 * 메뉴판 없이, 카카오 카테고리만으로 입장 전에 발급하는 질문 카드.
 * 매장 메뉴 DB가 없어도 동작하는 것이 목적이므로 메뉴 관련 질문은 넣지 않는다.
 */
export function buildPlaceCommunication(place: KakaoPlace, assessment: PlaceRiskAssessment, profile: Profile): StaffCommunication {
  const officialAllergens = profile.allergies.map((id) => ALLERGEN_BY_ID.get(id)).filter(Boolean);
  const extraFoods = (profile.foodAllergens ?? [])
    .map((id) => FOOD_ALLERGEN_BY_ID.get(id))
    .filter((food) => food && !food.officialAllergen);
  const conditionsKo = unique([
    ...officialAllergens.map((item) => item?.labelKo ?? ""),
    ...extraFoods.map((item) => item?.labelKo ?? ""),
    ...profile.diets.map((diet) => dietLabels[diet].ko),
  ]);
  const conditionsEn = unique([
    ...officialAllergens.map((item) => item?.labelEn ?? ""),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => dietLabels[diet].en),
  ]);
  const conditionsJa = unique([
    ...profile.allergies.map((id) => allergenTravelerLabels[id].ja),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => localized(dietLabels[diet], "ja")),
  ]);
  const conditionsZh = unique([
    ...profile.allergies.map((id) => allergenTravelerLabels[id].zh),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => localized(dietLabels[diet], "zh")),
  ]);
  const questions: StaffQuestion[] = [];

  if (assessment.rule) {
    questions.push({
      id: `cuisine:${assessment.rule.id}:signature`,
      ko: assessment.rule.signatureQuestion.ko,
      en: assessment.rule.signatureQuestion.en,
      ja: localized(assessment.rule.signatureQuestion, "ja"),
      zh: localized(assessment.rule.signatureQuestion, "zh"),
      responseMode: assessment.rule.signatureResponseMode,
    });
  }

  if (assessment.conflictingAllergens.length > 0) {
    const ko = assessment.conflictingAllergens.map((id) => ALLERGEN_BY_ID.get(id)?.labelKo ?? id);
    const en = assessment.conflictingAllergens.map((id) => ALLERGEN_BY_ID.get(id)?.labelEn ?? id);
    const ja = assessment.conflictingAllergens.map((id) => allergenTravelerLabels[id].ja);
    const zh = assessment.conflictingAllergens.map((id) => allergenTravelerLabels[id].zh);
    questions.push({
      id: `place:allergen-option:${[...assessment.conflictingAllergens].sort().join("-")}`,
      ko: `${ko.join("·")}을 쓰지 않는 메뉴가 있나요?`,
      en: `Do you have any dish without ${en.join(", ")}?`,
      ja: `${ja.join("・")}を使わない料理はありますか？`,
      zh: `有不使用${zh.join("、")}的菜品吗？`,
      responseMode: "yes-no",
    });
  }

  if (assessment.conflictingDiets.length > 0) {
    const ko = assessment.conflictingDiets.map((diet) => dietLabels[diet].ko);
    const en = assessment.conflictingDiets.map((diet) => dietLabels[diet].en);
    const ja = assessment.conflictingDiets.map((diet) => localized(dietLabels[diet], "ja"));
    const zh = assessment.conflictingDiets.map((diet) => localized(dietLabels[diet], "zh"));
    questions.push({
      id: `place:diet-option:${[...assessment.conflictingDiets].sort().join("-")}`,
      ko: `${ko.join("·")} 조건에 맞는 메뉴가 있나요?`,
      en: `Do you have anything that meets my ${en.join(", ")} requirement?`,
      ja: `${ja.join("・")}の条件に合う料理はありますか？`,
      zh: `有符合${zh.join("、")}要求的菜品吗？`,
      responseMode: "yes-no",
    });
  }

  if (conditionsKo.length === 0) {
    questions.push({
      id: "place:signature-ingredients",
      ko: "이 가게에서 가장 대표적인 메뉴의 주요 재료를 알려주세요.",
      en: "Could you tell me the main ingredients of your signature dish?",
      ja: "この店の看板料理の主な材料を教えてください。",
      zh: "请告诉我这家店招牌菜的主要原料。",
      responseMode: "open",
    });
  } else {
    questions.push({
      id: "place:shared-equipment",
      ko: "같은 조리도구·팬·튀김기름을 함께 사용하나요?",
      en: "Are shared utensils, pans, or frying oil used?",
      ja: "調理器具、フライパン、揚げ油を共用していますか？",
      zh: "会共用厨具、平底锅或炸油吗？",
      responseMode: "yes-no",
    });
  }

  const uniqueQuestionItems = uniqueQuestions(questions);

  return {
    titleKo: `${place.placeName}에 들어가기 전에 확인 부탁드립니다`,
    titleEn: `Before I come in to ${place.placeName}, may I check a few things?`,
    titleJa: `${place.placeName}に入店する前に確認させてください`,
    titleZh: `进入${place.placeName}前，请允许我确认几件事`,
    conditionKo: conditionsKo.length > 0 ? `제가 피해야 하는 항목: ${conditionsKo.join(" · ")}` : "등록한 알레르기·식이 조건이 없습니다.",
    conditionEn: conditionsEn.length > 0 ? `I need to avoid: ${conditionsEn.join(" · ")}` : "I have not selected an allergy or dietary restriction.",
    conditionJa: conditionsJa.length > 0 ? `避ける必要があるもの：${conditionsJa.join("・")}` : "アレルギーや食事制限は選択されていません。",
    conditionZh: conditionsZh.length > 0 ? `我需要避免：${conditionsZh.join("・")}` : "尚未选择过敏或饮食限制。",
    questions: uniqueQuestionItems,
    questionsKo: uniqueQuestionItems.map((question) => question.ko),
    questionsEn: uniqueQuestionItems.map((question) => question.en),
    questionsJa: uniqueQuestionItems.map((question) => question.ja),
    questionsZh: uniqueQuestionItems.map((question) => question.zh),
    cautionKo: "잘 모르시면 안전하다고 답하지 말고, 확인이 어렵다고 알려주세요.",
    cautionEn: "If you are unsure, please tell me that it cannot be confirmed rather than saying it is safe.",
    cautionJa: "分からない場合は、安全と言わず、確認できないと教えてください。",
    cautionZh: "如果不确定，请告知无法确认，不要回答安全。",
  };
}

export function localized(text: LocalizedText, language: Profile["language"]): string {
  if (language === "ko") return text.ko;
  if (language === "ja") return text.ja ?? text.en;
  if (language === "zh") return text.zh ?? text.en;
  return text.en;
}

export function menuSourceLabel(menu: MenuItem): string {
  if (!menu.provenance) return "출처 정보 없음";
  return menu.provenance.source === "ai-menu-scan" ? "현재 메뉴판 · AI 구조화" : menu.provenance.label;
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))];
}

export function buildStaffCommunication(menu: JudgedMenu | MenuItem, profile: Profile): StaffCommunication {
  const officialAllergens = profile.allergies.map((id) => ALLERGEN_BY_ID.get(id)).filter(Boolean);
  const extraFoods = (profile.foodAllergens ?? [])
    .map((id) => FOOD_ALLERGEN_BY_ID.get(id))
    .filter((food) => food && !food.officialAllergen);
  const conditionsKo = unique([
    ...officialAllergens.map((item) => item?.labelKo ?? ""),
    ...extraFoods.map((item) => item?.labelKo ?? ""),
    ...profile.diets.map((diet) => dietLabels[diet].ko),
  ]);
  const conditionsEn = unique([
    ...officialAllergens.map((item) => item?.labelEn ?? ""),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => dietLabels[diet].en),
  ]);
  const conditionsJa = unique([
    ...profile.allergies.map((id) => allergenTravelerLabels[id].ja),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => localized(dietLabels[diet], "ja")),
  ]);
  const conditionsZh = unique([
    ...profile.allergies.map((id) => allergenTravelerLabels[id].zh),
    ...extraFoods.map((item) => item?.labelEn ?? ""),
    ...profile.diets.map((diet) => localized(dietLabels[diet], "zh")),
  ]);

  const questions: StaffQuestion[] = [];
  const allergenConditionsKo = unique([...officialAllergens.map((item) => item?.labelKo ?? ""), ...extraFoods.map((item) => item?.labelKo ?? "")]);
  const allergenConditionsEn = unique([...officialAllergens.map((item) => item?.labelEn ?? ""), ...extraFoods.map((item) => item?.labelEn ?? "")]);
  const allergenConditionsJa = unique([...profile.allergies.map((id) => allergenTravelerLabels[id].ja), ...extraFoods.map((item) => item?.labelEn ?? "")]);
  const allergenConditionsZh = unique([...profile.allergies.map((id) => allergenTravelerLabels[id].zh), ...extraFoods.map((item) => item?.labelEn ?? "")]);
  const dietConditionsKo = profile.diets.map((diet) => dietLabels[diet].ko);
  const dietConditionsEn = profile.diets.map((diet) => dietLabels[diet].en);
  const dietConditionsJa = profile.diets.map((diet) => localized(dietLabels[diet], "ja"));
  const dietConditionsZh = profile.diets.map((diet) => localized(dietLabels[diet], "zh"));

  if (allergenConditionsKo.length > 0) {
    questions.push({
      id: `menu:allergens:${[...profile.allergies, ...(profile.foodAllergens ?? [])].sort().join("-")}`,
      ko: `이 메뉴의 재료·육수·소스에 ${allergenConditionsKo.join("·")} 성분이 들어가나요?`,
      en: `Do the ingredients, broth, or sauce contain ${allergenConditionsEn.join(", ")}?`,
      ja: `材料、スープ、ソースに${allergenConditionsJa.join("・")}が含まれていますか？`,
      zh: `原料、汤底或酱汁中含${allergenConditionsZh.join("、")}吗？`,
      responseMode: "yes-no",
    });
  }
  if (dietConditionsKo.length > 0) {
    questions.push({
      id: `menu:diets:${[...profile.diets].sort().join("-")}`,
      ko: `이 메뉴의 재료·육수·소스가 ${dietConditionsKo.join("·")} 조건에 맞나요?`,
      en: `Do all ingredients, broth, and sauces meet my ${dietConditionsEn.join(", ")} requirements?`,
      ja: `すべての材料、スープ、ソースは${dietConditionsJa.join("・")}の条件に合いますか？`,
      zh: `所有原料、汤底和酱汁都符合${dietConditionsZh.join("、")}要求吗？`,
      responseMode: "yes-no",
    });
  }
  if (conditionsKo.length === 0) {
    questions.push({
      id: "menu:main-ingredients",
      ko: "이 메뉴의 주요 재료와 육수·소스에 무엇이 들어가는지 알려주세요.",
      en: "Could you tell me the main ingredients, including the broth and sauce?",
      ja: "スープやソースを含む主な材料を教えてください。",
      zh: "请告诉我主要原料，包括汤底和酱汁。",
      responseMode: "open",
    });
  }

  if (menu.verificationClaim) {
    questions.push({
      id: `menu:claim:${menu.verificationClaim.key}`,
      ko: menu.verificationClaim.questionKo,
      en: menu.verificationClaim.questionEn,
      ja: menu.verificationClaim.questionJa ?? menu.verificationClaim.questionEn,
      zh: menu.verificationClaim.questionZh ?? menu.verificationClaim.questionEn,
      responseMode: "yes-no",
    });
  }

  if (profile.allergies.length > 0 || (profile.foodAllergens?.length ?? 0) > 0) {
    questions.push({ id: "menu:shared-equipment", ko: "같은 조리도구·팬·튀김기름을 함께 사용하나요?", en: "Are shared utensils, pans, or frying oil used?", ja: "調理器具、フライパン、揚げ油を共用していますか？", zh: "会共用厨具、平底锅或炸油吗？", responseMode: "yes-no" });
  }

  if (profile.diets.length > 0) {
    questions.push({ id: "menu:removable-conflicts", ko: "제 조건에 맞지 않는 재료를 빼고 조리할 수 있나요?", en: "Can this be prepared without ingredients that conflict with my dietary needs?", ja: "食事条件に合わない材料を抜いて調理できますか？", zh: "可以去掉不符合我饮食要求的原料后制作吗？", responseMode: "yes-no" });
  }

  const uniqueQuestionItems = uniqueQuestions(questions);

  return {
    titleKo: `${menu.name} 주문 전에 확인 부탁드립니다`,
    titleEn: `Please check before I order ${menu.nameEn}`,
    titleJa: `${menu.name}を注文する前に確認をお願いします`,
    titleZh: `点${menu.name}前，请帮我确认`,
    conditionKo: conditionsKo.length > 0 ? `제가 피해야 하는 항목: ${conditionsKo.join(" · ")}` : "등록한 알레르기·식이 조건이 없습니다.",
    conditionEn: conditionsEn.length > 0 ? `I need to avoid: ${conditionsEn.join(" · ")}` : "I have not selected an allergy or dietary restriction.",
    conditionJa: conditionsJa.length > 0 ? `避ける必要があるもの：${conditionsJa.join("・")}` : "アレルギーや食事制限は選択されていません。",
    conditionZh: conditionsZh.length > 0 ? `我需要避免：${conditionsZh.join("・")}` : "尚未选择过敏或饮食限制。",
    questions: uniqueQuestionItems,
    questionsKo: uniqueQuestionItems.map((question) => question.ko),
    questionsEn: uniqueQuestionItems.map((question) => question.en),
    questionsJa: uniqueQuestionItems.map((question) => question.ja),
    questionsZh: uniqueQuestionItems.map((question) => question.zh),
    cautionKo: "잘 모르시면 안전하다고 답하지 말고, 확인이 어렵다고 알려주세요.",
    cautionEn: "If you are unsure, please tell me that it cannot be confirmed rather than saying it is safe.",
    cautionJa: "分からない場合は、安全と言わず、確認できないと教えてください。",
    cautionZh: "如果不确定，请告知无法确认，不要回答安全。",
  };
}

function uniqueQuestions(questions: StaffQuestion[]): StaffQuestion[] {
  return [...new Map(questions.map((question) => [question.id, question])).values()];
}
