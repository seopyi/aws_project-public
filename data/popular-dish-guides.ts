import { dishKnowledgeId, normalizeDishName } from "@/lib/dish-knowledge";
import type { DishKnowledgeRecord, LocalizedText, MenuCultureGuide } from "@/lib/types";

interface PopularDishDefinition {
  nameKo: string;
  nameEn: string;
  aliases: string[];
  category: string;
  description: string;
  spiceLevel: number;
  cultureGuide: MenuCultureGuide;
}

const GENERATED_AT = "2026-08-25T00:00:00.000Z";

const tx = (ko: string, en: string, ja: string, zh: string): LocalizedText => ({ ko, en, ja, zh });

const guide = (
  taste: LocalizedText,
  texture: LocalizedText,
  similarTo: LocalizedText,
  howToEat: LocalizedText[],
  pairing: LocalizedText,
  orderTip?: LocalizedText,
): MenuCultureGuide => ({ taste, texture, similarTo, howToEat, pairing, ...(orderTip ? { orderTip } : {}) });

const definitions: PopularDishDefinition[] = [
  {
    nameKo: "엽기떡볶이", nameEn: "Yeopgi Tteokbokki", aliases: ["엽떡", "동대문엽기떡볶이", "Yeopdduk"], category: "떡볶이", spiceLevel: 5,
    description: "강한 매운맛으로 유명한 국물 떡볶이 스타일의 메뉴예요. 지점과 단계에 따라 맵기가 달라질 수 있어요.",
    cultureGuide: guide(
      tx("달고 짭짤한 맛 뒤에 강한 고추 매운맛", "Sweet and savory first, followed by intense chili heat", "甘辛さの後に強い唐辛子の辛さ", "先甜咸、随后是强烈的辣椒辣味"),
      tx("쫄깃한 떡과 걸쭉한 소스", "Chewy rice cakes in a thick sauce", "弾力のある餅と濃いソース", "有嚼劲的年糕配浓稠酱汁"),
      tx("아주 매운 소스에 조린 쫄깃한 떡", "Extra-chewy rice cakes simmered in an intensely spicy sauce", "激辛だれで煮込んだ、もちに近い弾力の餅", "用超辣酱汁煮的有嚼劲年糕"),
      [tx("처음에는 소스를 적게 묻혀 맛보고, 달걀·치즈·주먹밥으로 매운맛을 조절해요.", "Try a lightly coated piece first, then balance the heat with egg, cheese, or rice balls.", "最初はソースを少なめにして、卵・チーズ・おにぎりで辛さを調整します。", "先少蘸酱尝一口，再用鸡蛋、奶酪或饭团缓解辣味。")],
      tx("허니콤보 스타일의 달콤한 간장치킨 또는 주먹밥", "Honey Combo-style sweet soy chicken or rice balls", "ハニーコンボ風の甘い醤油チキン、またはおにぎり", "蜂蜜甜酱油炸鸡或饭团"),
      tx("한국의 ‘덜 매운맛’도 매우 매울 수 있으니 맵기 단계를 먼저 확인하세요.", "Even a lower spice level can be very hot; check the level before ordering.", "低い辛さ段階でもかなり辛いことがあるので、注文前に確認してください。", "即使较低辣度也可能很辣，请先确认辣度。"),
    ),
  },
  {
    nameKo: "허니콤보", nameEn: "Honey Combo Chicken", aliases: ["교촌허니콤보", "허니 콤보", "Honey Combo"], category: "치킨", spiceLevel: 0,
    description: "달콤한 허니 간장 풍미를 입힌 치킨 메뉴로, 매운 음식과 단짠 조합으로 자주 언급돼요.",
    cultureGuide: guide(
      tx("꿀의 단맛과 짭짤한 간장 풍미", "Sweet honey with a salty soy glaze", "はちみつの甘さと醤油の塩味", "蜂蜜甜味与咸香酱油味"),
      tx("겉은 바삭하고 속은 촉촉한 치킨", "Crisp outside and juicy inside", "外はカリッと、中はジューシー", "外脆里嫩"),
      tx("허니 테리야키 글레이즈를 입힌 프라이드치킨", "Fried chicken coated in a honey-teriyaki-style glaze", "はちみつ照り焼き風のたれを絡めたフライドチキン", "裹蜂蜜照烧风味酱汁的炸鸡"),
      [tx("한 조각씩 먹고 치킨무로 단맛과 기름진 맛을 정리해요.", "Eat one piece at a time and use pickled radish to refresh your palate.", "一切れずつ食べ、チキンムで口をさっぱりさせます。", "一块块吃，配腌萝卜解腻。")],
      tx("엽기떡볶이처럼 매우 매운 떡볶이", "Very spicy tteokbokki such as Yeopgi Tteokbokki", "ヨプトッのような激辛トッポッキ", "像辣炒年糕这类很辣的年糕料理"),
    ),
  },
  {
    nameKo: "후라이드치킨", nameEn: "Korean Fried Chicken", aliases: ["프라이드치킨", "후라이드", "Fried Chicken"], category: "치킨", spiceLevel: 0,
    description: "얇고 바삭한 튀김옷이 특징인 한국식 프라이드치킨이에요.",
    cultureGuide: guide(
      tx("담백하고 짭짤한 튀김 풍미", "Lightly salted, savory fried flavor", "あっさりした塩味と揚げ物の香ばしさ", "清淡咸香的油炸风味"),
      tx("얇고 바삭한 껍질과 촉촉한 속살", "Thin crisp coating with juicy meat", "薄くカリッとした衣とジューシーな肉", "薄脆外皮与多汁鸡肉"),
      tx("더 얇고 바삭한 튀김옷의 프라이드치킨", "Fried chicken with a thinner, crunchier coating", "衣が薄く、よりカリカリしたフライドチキン", "外皮更薄更脆的炸鸡"),
      [tx("치킨무를 번갈아 먹고, 소스는 별도로 찍어 바삭함을 유지해요.", "Alternate with pickled radish and dip sauce on the side to keep it crisp.", "チキンムを合間に食べ、ソースは別添えでつけます。", "搭配腌萝卜，酱汁另蘸以保持酥脆。")],
      tx("치킨무와 맥주 또는 탄산음료", "Pickled radish with beer or a soft drink", "チキンムとビール、または炭酸飲料", "腌萝卜配啤酒或汽水"),
    ),
  },
  {
    nameKo: "양념치킨", nameEn: "Sweet and Spicy Fried Chicken", aliases: ["양념 치킨", "Seasoned Chicken"], category: "치킨", spiceLevel: 2,
    description: "튀긴 치킨에 달콤하고 매콤한 붉은 양념을 버무린 메뉴예요.",
    cultureGuide: guide(
      tx("달콤하고 새콤하며 은근히 매운 양념", "Sweet, tangy, and mildly spicy glaze", "甘酸っぱく、ほどよく辛いたれ", "酸甜微辣的酱汁"),
      tx("소스가 배어 촉촉하고 가장자리는 살짝 바삭해요", "Saucy and moist with lightly crisp edges", "たれが絡んでしっとり、縁は少しカリッと", "酱汁湿润，边缘略脆"),
      tx("달콤한 칠리 글레이즈를 입힌 프라이드치킨", "Fried chicken in a sweet chili glaze", "スイートチリだれのフライドチキン", "裹甜辣酱的炸鸡"),
      [tx("손이나 포크로 먹고 치킨무로 입안을 정리해요.", "Eat with your hands or a fork, then refresh with pickled radish.", "手またはフォークで食べ、チキンムで口直しします。", "用手或叉子吃，配腌萝卜解腻。")],
      tx("후라이드치킨 반반과 탄산음료", "Half plain fried chicken and a soft drink", "フライドチキンとのハーフ＆ハーフ、炭酸飲料", "原味炸鸡双拼与汽水"),
    ),
  },
  {
    nameKo: "간장치킨", nameEn: "Soy Garlic Chicken", aliases: ["간장 치킨", "Soy Garlic Chicken"], category: "치킨", spiceLevel: 0,
    description: "간장과 마늘을 중심으로 한 단짠 소스를 입힌 한국식 치킨이에요.",
    cultureGuide: guide(
      tx("달콤짭짤한 간장과 마늘 향", "Sweet-salty soy with garlic aroma", "甘辛い醤油とにんにくの香り", "甜咸酱油与蒜香"),
      tx("얇은 소스 코팅 아래 바삭한 튀김옷", "Crisp coating beneath a thin glaze", "薄いたれの下にカリッとした衣", "薄酱汁下仍有酥脆外皮"),
      tx("갈릭 테리야키 스타일의 프라이드치킨", "Garlic-teriyaki-style fried chicken", "ガーリック照り焼き風フライドチキン", "蒜香照烧风炸鸡"),
      [tx("소스가 진하니 흰살과 껍질을 함께 한입씩 먹어요.", "Take bites with both meat and skin to balance the glaze.", "たれが濃いので、身と皮を一緒に食べます。", "酱味较浓，鸡肉和外皮一起吃更平衡。")],
      tx("매운 떡볶이 또는 치킨무", "Spicy tteokbokki or pickled radish", "辛いトッポッキ、またはチキンム", "辣炒年糕或腌萝卜"),
    ),
  },
  {
    nameKo: "뿌링클", nameEn: "Cheese Seasoning Chicken", aliases: ["뿌링클치킨", "뿌링클 치킨"], category: "치킨", spiceLevel: 0,
    description: "치즈 계열의 달고 짭짤한 가루 시즈닝을 뿌린 치킨 스타일이에요.",
    cultureGuide: guide(
      tx("달고 짭짤하며 치즈 시즈닝 향이 진해요", "Sweet, salty, and strongly cheese-seasoned", "甘じょっぱく、チーズ風味が濃い", "甜咸且芝士调味浓郁"),
      tx("바삭한 치킨에 고운 가루가 묻어 있어요", "Crisp chicken dusted with fine seasoning", "カリッとしたチキンに細かな粉末シーズニング", "酥脆炸鸡裹着细腻调味粉"),
      tx("치즈 스낵 가루를 입힌 프라이드치킨", "Fried chicken coated like a cheese-flavored snack", "チーズスナックの粉をまぶしたフライドチキン", "像裹了芝士薯片粉的炸鸡"),
      [tx("가루가 떨어지기 쉬워 접시 위에서 먹고, 제공되는 소스는 조금씩 찍어요.", "Eat over the plate and dip lightly in the accompanying sauce.", "粉が落ちやすいので皿の上で食べ、ソースは少しずつつけます。", "调味粉易掉，请在盘子上吃，酱汁少量蘸取。")],
      tx("치즈·요거트 계열 디핑소스와 탄산음료", "Cheese or yogurt-style dip with a soft drink", "チーズ・ヨーグルト系ディップと炭酸飲料", "芝士或酸奶风味蘸酱配汽水"),
    ),
  },
  {
    nameKo: "삼겹살", nameEn: "Grilled Pork Belly", aliases: ["삼겹살구이", "Pork Belly"], category: "구이", spiceLevel: 0,
    description: "두툼한 돼지 삼겹살을 테이블에서 구워 쌈으로 즐기는 대표적인 외식 메뉴예요.",
    cultureGuide: guide(
      tx("고소하고 짭짤한 구운 돼지고기 풍미", "Rich, savory grilled pork flavor", "香ばしくコクのある豚肉の味", "浓郁咸香的烤猪肉味"),
      tx("겉은 노릇하고 속은 쫄깃하며 기름져요", "Browned outside, chewy and rich inside", "外は香ばしく、中は弾力があり脂がのる", "外焦香，内里有嚼劲且油润"),
      tx("두툼하게 자른 베이컨이나 무양념 포크 바비큐", "Thick-cut bacon or unseasoned pork barbecue", "厚切りベーコン、または味付け前のポークBBQ", "厚切培根或原味烤五花肉"),
      [tx("익은 고기와 마늘·쌈장을 상추에 올려 한입에 싸 먹어요.", "Wrap cooked pork, garlic, and ssamjang in lettuce and eat it in one bite.", "焼けた肉、にんにく、サムジャンを葉野菜で包み、一口で食べます。", "把熟肉、蒜和包饭酱放在生菜里一口吃下。")],
      tx("상추쌈, 파채와 볶음밥", "Lettuce wraps, scallion salad, and fried rice", "サンチュ、ねぎサラダ、締めの炒飯", "生菜包、葱丝和最后的炒饭"),
      tx("직원이 굽는 매장인지 직접 굽는 매장인지 먼저 확인하면 편해요.", "Check whether staff grill the meat or guests cook it themselves.", "店員が焼く店か、自分で焼く店か確認すると安心です。", "先确认是店员烤还是自己烤。"),
    ),
  },
  {
    nameKo: "제육볶음", nameEn: "Spicy Stir-fried Pork", aliases: ["제육", "돼지불고기"], category: "볶음", spiceLevel: 3,
    description: "돼지고기를 고추장 계열 양념과 채소에 매콤하게 볶은 밥반찬이에요.",
    cultureGuide: guide(
      tx("매콤달콤하고 불향이 나는 돼지고기", "Sweet-spicy pork with a smoky sear", "甘辛く、香ばしく炒めた豚肉", "甜辣并带锅气的猪肉"),
      tx("얇고 부드러운 고기와 아삭한 채소", "Tender thin pork with crisp vegetables", "薄く柔らかな豚肉と歯ごたえのある野菜", "嫩薄猪肉配爽脆蔬菜"),
      tx("고추장 칠리 소스로 볶은 포크 바비큐", "Stir-fried pork barbecue in a gochujang chili sauce", "コチュジャンで炒めたポークBBQ", "用韩式辣椒酱炒的猪肉"),
      [tx("밥 위에 조금씩 올리거나 상추에 싸서 먹어요.", "Place a little over rice or wrap it in lettuce.", "ご飯にのせるか、葉野菜で包んで食べます。", "放在米饭上或用生菜包着吃。")],
      tx("흰쌀밥, 상추와 달걀찜", "Rice, lettuce, and steamed egg", "白ご飯、サンチュ、ケランチム", "米饭、生菜和蒸蛋"),
    ),
  },
  {
    nameKo: "닭갈비", nameEn: "Spicy Stir-fried Chicken", aliases: ["춘천닭갈비", "Dakgalbi"], category: "볶음", spiceLevel: 3,
    description: "양념한 닭고기와 양배추, 떡을 철판에서 함께 볶아 먹는 메뉴예요.",
    cultureGuide: guide(
      tx("매콤달콤한 고추장 양념과 닭고기 감칠맛", "Sweet-spicy gochujang with savory chicken", "甘辛いコチュジャンと鶏肉の旨味", "甜辣韩式辣酱与鸡肉鲜味"),
      tx("부드러운 닭고기, 아삭한 양배추와 쫄깃한 떡", "Tender chicken, crisp cabbage, and chewy rice cakes", "柔らかな鶏肉、歯ごたえのあるキャベツ、弾力のある餅", "嫩鸡肉、爽脆卷心菜和有嚼劲年糕"),
      tx("매운 소스로 철판에 볶는 치킨과 채소", "Chicken and vegetables stir-fried on a griddle in spicy sauce", "辛いたれで鉄板炒めにした鶏肉と野菜", "用辣酱在铁板上炒的鸡肉蔬菜"),
      [tx("직원이 다 익었다고 안내한 뒤 먹고, 남은 양념에는 볶음밥을 주문해요.", "Wait until staff say it is cooked, then finish with fried rice in the remaining sauce.", "店員が焼き上がりを案内してから食べ、最後に炒飯を追加します。", "等店员确认熟透后再吃，最后用剩余酱汁炒饭。")],
      tx("우동사리 또는 마무리 볶음밥", "Extra udon noodles or fried rice to finish", "うどん追加、または締めの炒飯", "加乌冬面或最后炒饭"),
    ),
  },
  {
    nameKo: "부대찌개", nameEn: "Sausage Stew", aliases: ["부대전골", "Army Stew"], category: "찌개", spiceLevel: 3,
    description: "햄·소시지·김치·라면사리 등을 매콤한 국물에 함께 끓이는 푸짐한 찌개예요.",
    cultureGuide: guide(
      tx("짭짤하고 매콤하며 햄의 진한 감칠맛", "Salty, spicy, and deeply savory from ham and sausage", "塩気と辛さがあり、ハムの旨味が濃い", "咸辣，火腿与香肠鲜味浓"),
      tx("부드러운 햄·두부와 꼬들한 라면", "Soft ham and tofu with springy noodles", "柔らかなハムと豆腐、弾力のあるラーメン", "软嫩火腿豆腐配筋道方便面"),
      tx("매콤한 김치 국물의 소시지·라면 전골", "A spicy kimchi-broth hot pot with sausage and ramen", "キムチスープのソーセージ入りラーメン鍋", "泡菜辣汤里的香肠方便面锅"),
      [tx("테이블에서 끓여 라면이 익으면 앞접시에 덜고 밥과 함께 먹어요.", "Let it boil at the table, then serve noodles and stew into your bowl with rice.", "卓上で煮込み、麺が煮えたら取り分けてご飯と食べます。", "在桌上煮开，面熟后盛到小碗配米饭吃。")],
      tx("흰쌀밥과 라면사리", "Steamed rice and extra ramen noodles", "白ご飯と追加ラーメン", "米饭和加方便面"),
    ),
  },
  {
    nameKo: "순두부찌개", nameEn: "Soft Tofu Stew", aliases: ["순두부", "Sundubu Jjigae"], category: "찌개", spiceLevel: 3,
    description: "몽글몽글한 순두부를 매콤한 국물에 끓여 뚝배기에 내는 찌개예요.",
    cultureGuide: guide(
      tx("얼큰한 국물과 담백한 두부의 조화", "Spicy broth balanced by mild tofu", "辛いスープと淡白な豆腐の組み合わせ", "辣汤与清淡豆腐的平衡"),
      tx("아주 부드러운 두부와 뜨거운 국물", "Silky-soft tofu in piping-hot broth", "とても柔らかな豆腐と熱いスープ", "丝滑嫩豆腐与滚烫汤汁"),
      tx("매콤한 국물에 실키 두부를 넣은 스튜", "A spicy stew filled with silky tofu", "辛いスープに絹ごし豆腐を入れた鍋", "放入嫩豆腐的辣汤"),
      [tx("뚝배기가 매우 뜨거우니 밥에 조금씩 덜어 식혀 먹어요.", "The stone bowl is very hot; spoon small portions over rice to cool them.", "器が非常に熱いので、ご飯に少しずつのせて冷まします。", "石锅很烫，可少量舀到米饭上晾凉再吃。")],
      tx("흰쌀밥과 김", "Steamed rice and roasted seaweed", "白ご飯と韓国のり", "米饭和烤海苔"),
    ),
  },
  {
    nameKo: "냉면", nameEn: "Cold Buckwheat Noodles", aliases: ["물냉면", "평양냉면", "함흥냉면", "Naengmyeon"], category: "면", spiceLevel: 1,
    description: "차가운 육수나 매콤한 양념에 질긴 면을 말아 먹는 한국식 냉면이에요.",
    cultureGuide: guide(
      tx("육수형은 시원하고 새콤하며, 비빔형은 매콤달콤해요", "Broth versions are cool and tangy; mixed versions are sweet-spicy", "スープ式はさっぱり酸味があり、ビビン式は甘辛い", "汤冷面清凉酸爽，拌冷面甜辣"),
      tx("가늘고 탄력이 강한 차가운 면", "Thin, cold noodles with a firm chew", "細く、強い弾力のある冷たい麺", "细而有韧劲的冷面"),
      tx("차가운 육수의 쫄깃한 메밀면", "Chewy buckwheat-style noodles served in chilled broth", "冷たいスープで食べる弾力のあるそば風麺", "冰凉汤中的有嚼劲荞麦风味面"),
      [tx("먼저 육수 맛을 보고 식초와 겨자는 조금씩 더하며, 면은 필요하면 가위로 잘라요.", "Taste the broth first, add vinegar and mustard gradually, and cut noodles if needed.", "まずスープを味わい、酢とからしを少しずつ加え、必要なら麺を切ります。", "先尝汤，再少量加醋和芥末，必要时用剪刀剪面。")],
      tx("숯불고기 또는 만두", "Charcoal-grilled meat or dumplings", "炭火焼肉、またはマンドゥ", "炭烤肉或饺子"),
    ),
  },
  {
    nameKo: "족발", nameEn: "Braised Pig's Trotters", aliases: ["왕족발", "Jokbal"], category: "보쌈·족발", spiceLevel: 0,
    description: "돼지 족을 간장 향의 육수에 오래 삶아 얇게 썬 공유 메뉴예요.",
    cultureGuide: guide(
      tx("달큰하고 짭짤한 간장 향과 고기 풍미", "Sweet-salty soy aroma with rich pork flavor", "甘じょっぱい醤油の香りと豚肉のコク", "甜咸酱香与浓郁猪肉味"),
      tx("껍질은 쫀득하고 살코기는 부드러워요", "Bouncy skin with tender meat", "皮はぷるっと弾力があり、肉は柔らかい", "猪皮Q弹，瘦肉柔嫩"),
      tx("향신 간장에 조린 부드러운 돼지고기", "Tender pork braised in aromatic soy seasoning", "香味醤油で煮込んだ柔らかな豚肉", "香料酱油卤制的软嫩猪肉"),
      [tx("새우젓이나 쌈장을 조금 올려 상추·마늘과 싸 먹어요.", "Add a little dipping sauce and wrap it with lettuce and garlic.", "たれを少しつけ、葉野菜とにんにくで包みます。", "蘸少量酱汁，与生菜和蒜一起包着吃。")],
      tx("막국수와 상추쌈", "Spicy buckwheat noodles and lettuce wraps", "マッククスと葉野菜", "辣拌荞麦面和生菜包"),
    ),
  },
  {
    nameKo: "보쌈", nameEn: "Boiled Pork Wraps", aliases: ["수육보쌈", "Bossam"], category: "보쌈·족발", spiceLevel: 0,
    description: "부드럽게 삶은 돼지고기를 김치와 채소에 싸 먹는 공유 메뉴예요.",
    cultureGuide: guide(
      tx("담백한 돼지고기와 짭짤하고 매콤한 보쌈김치", "Mild pork with salty, spicy bossam kimchi", "淡白な豚肉と塩辛く辛いポッサムキムチ", "清淡猪肉配咸辣包肉泡菜"),
      tx("고기는 부드럽고 김치와 무는 아삭해요", "Tender pork with crisp kimchi and radish", "柔らかな豚肉と歯ごたえのあるキムチ・大根", "软嫩猪肉配爽脆泡菜萝卜"),
      tx("삶은 돼지고기를 채소와 절임 반찬에 싸 먹는 요리", "Boiled pork wrapped with greens and pickled sides", "ゆで豚を葉野菜と漬物で包む料理", "用蔬菜和腌菜包着白切猪肉吃"),
      [tx("배추나 상추에 고기·김치·소스를 조금씩 올려 한입에 먹어요.", "Build a one-bite wrap with greens, pork, kimchi, and a little sauce.", "葉野菜に肉、キムチ、たれを少しのせて一口で食べます。", "用菜叶包猪肉、泡菜和少量酱汁一口吃下。")],
      tx("쟁반국수 또는 굴김치", "Spicy mixed noodles or oyster kimchi", "辛い和え麺、または牡蠣入りキムチ", "辣拌面或牡蛎泡菜"),
    ),
  },
  {
    nameKo: "순대", nameEn: "Korean Blood Sausage", aliases: ["찹쌀순대", "Sundae"], category: "분식", spiceLevel: 0,
    description: "당면과 곡물 등을 돼지 창자에 채워 쪄낸 한국식 순대예요.",
    cultureGuide: guide(
      tx("담백하고 고소하며 내장 특유의 향이 약간 있어요", "Mild and nutty with a light offal aroma", "淡白で香ばしく、内臓特有の香りが少しある", "清淡带坚果香，并有轻微内脏气味"),
      tx("속은 부드럽고 당면은 탱글하며 껍질은 쫄깃해요", "Soft filling, springy noodles, and chewy casing", "中は柔らかく、春雨は弾力があり、皮はもちっとする", "馅软、粉丝弹、外皮有嚼劲"),
      tx("당면을 채운 부드러운 블러드 소시지", "A mild blood sausage filled largely with glass noodles", "春雨を多く詰めたマイルドなブラッドソーセージ", "以粉丝为主馅的温和血肠"),
      [tx("지역에 따라 소금·쌈장·초장을 조금 찍어 먹어요.", "Dip lightly in salt, ssamjang, or vinegared chili sauce depending on the region.", "地域により、塩・サムジャン・酢コチュジャンを少しつけます。", "不同地区会蘸盐、包饭酱或醋辣酱。")],
      tx("떡볶이 소스와 모둠튀김", "Tteokbokki sauce and assorted fried snacks", "トッポッキのたれと揚げ物盛り合わせ", "辣炒年糕酱和炸物拼盘"),
    ),
  },
  {
    nameKo: "닭발", nameEn: "Spicy Chicken Feet", aliases: ["무뼈닭발", "국물닭발", "Chicken Feet"], category: "야식", spiceLevel: 5,
    description: "닭발을 강한 매운 양념에 볶거나 국물 있게 조리한 야식 메뉴예요.",
    cultureGuide: guide(
      tx("불향과 단맛이 섞인 매우 강한 매운맛", "Very spicy with smoky, slightly sweet seasoning", "香ばしさと甘みのある非常に辛い味", "带焦香和微甜的强烈辣味"),
      tx("콜라겐이 많아 쫀득하고 오돌오돌해요", "Gelatinous, bouncy, and slightly crunchy", "ゼラチン質で弾力があり、コリコリする", "胶质丰富，Q弹略脆"),
      tx("아주 매운 소스의 쫀득한 닭 껍질·연골 요리", "Chewy chicken skin and cartilage in an intensely spicy sauce", "激辛だれの、弾力ある鶏皮・軟骨料理", "超辣酱汁中的Q弹鸡皮软骨料理"),
      [tx("뼈 유무를 확인하고 작은 양부터 먹으며 주먹밥이나 달걀찜을 곁들여요.", "Check whether it is boneless, start with a small bite, and pair with rice balls or steamed egg.", "骨の有無を確認し、少量から食べ、卵蒸しやおにぎりを添えます。", "确认是否去骨，先吃小口，搭配饭团或蒸蛋。")],
      tx("주먹밥과 달걀찜", "Rice balls and steamed egg", "おにぎりとケランチム", "饭团和蒸蛋"),
    ),
  },
  {
    nameKo: "곱창구이", nameEn: "Grilled Beef Intestines", aliases: ["곱창", "소곱창", "막창구이", "Gopchang"], category: "구이", spiceLevel: 1,
    description: "손질한 소 내장을 채소와 함께 철판에 구워 먹는 메뉴예요.",
    cultureGuide: guide(
      tx("기름지고 고소하며 구운 내장의 진한 풍미", "Rich, nutty, and deeply savory grilled offal", "脂がのって香ばしく、内臓の旨味が濃い", "油润焦香，内脏风味浓郁"),
      tx("겉은 바삭하고 속은 쫄깃하며 기름져요", "Crisp outside, chewy and rich inside", "外はカリッと、中は弾力があり脂が多い", "外脆内韧且油润"),
      tx("겉을 바삭하게 구운 쫄깃한 내장 바비큐", "Chewy offal barbecue grilled until crisp at the edges", "縁をカリッと焼いた弾力のあるホルモン焼き", "边缘烤脆的有嚼劲内脏烧烤"),
      [tx("직원이 익었다고 안내한 뒤 부추·양파와 먹고, 마지막에 볶음밥을 주문해요.", "Wait until staff say it is cooked, eat with chives and onion, then finish with fried rice.", "焼き上がりを確認して、にら・玉ねぎと食べ、最後に炒飯を頼みます。", "等店员确认熟后配韭菜洋葱吃，最后炒饭。")],
      tx("부추무침과 마무리 볶음밥", "Seasoned chives and fried rice to finish", "にら和えと締めの炒飯", "拌韭菜和最后的炒饭"),
    ),
  },
  {
    nameKo: "육회", nameEn: "Seasoned Raw Beef", aliases: ["한우육회", "Beef Tartare"], category: "회", spiceLevel: 0,
    description: "가늘게 썬 생소고기를 참기름 계열 양념과 배 등에 곁들이는 메뉴예요.",
    cultureGuide: guide(
      tx("고소한 참기름, 은은한 단맛과 생고기의 담백함", "Nutty sesame oil, gentle sweetness, and mild raw beef", "ごま油の香ばしさ、ほのかな甘み、生牛肉の淡白さ", "芝麻油香、淡淡甜味与生牛肉清味"),
      tx("차갑고 부드러우며 배는 아삭해요", "Cool, tender beef with crisp pear", "冷たく柔らかな牛肉とシャキッとした梨", "冰凉嫩牛肉配爽脆梨丝"),
      tx("참기름과 배를 곁들인 한국식 비프 타르타르", "Korean-style beef tartare with sesame oil and pear", "ごま油と梨を添えた韓国風ユッケ", "配芝麻油和梨的韩式生拌牛肉"),
      [tx("노른자와 양념을 가볍게 섞고 배채와 함께 조금씩 먹어요.", "Gently mix in the yolk and seasoning, then eat small bites with pear.", "卵黄とたれを軽く混ぜ、梨と一緒に少しずつ食べます。", "轻拌蛋黄和调料，配梨丝小口吃。")],
      tx("배채와 김 또는 육회비빔밥", "Pear, roasted seaweed, or yukhoe bibimbap", "梨、韓国のり、またはユッケビビンバ", "梨丝、烤海苔或生牛肉拌饭"),
      tx("생고기 섭취가 어려운 경우 익힌 메뉴를 선택하세요.", "Choose a cooked dish if you avoid raw meat.", "生肉を避ける場合は、加熱済みの料理を選んでください。", "如不吃生肉，请选择熟食。"),
    ),
  },
  {
    nameKo: "간장게장", nameEn: "Soy-marinated Raw Crab", aliases: ["게장", "Soy Marinated Crab"], category: "게장", spiceLevel: 0,
    description: "손질한 생게를 달고 짭짤한 간장 양념에 숙성한 밥반찬이에요.",
    cultureGuide: guide(
      tx("짭짤하고 달큰한 간장 맛과 진한 게 감칠맛", "Sweet-salty soy with rich crab umami", "甘じょっぱい醤油と濃いカニの旨味", "甜咸酱油味与浓郁蟹鲜味"),
      tx("게살은 부드럽고 젤리처럼 촉촉해요", "Soft, moist crab meat with a custardy texture", "身は柔らかく、ねっとりとした食感", "蟹肉柔软湿润，略带凝胶感"),
      tx("간장에 숙성한 부드러운 생게", "Soft raw crab cured in a sweet soy marinade", "甘い醤油だれで熟成させた生のカニ", "用甜酱油腌制的软嫩生蟹"),
      [tx("껍데기의 살을 밥에 짜 넣고 간장 양념을 조금씩 비벼 먹어요.", "Squeeze crab meat onto rice and mix in only a little marinade at a time.", "殻の身をご飯に出し、たれを少しずつ混ぜます。", "把蟹肉挤到米饭上，少量拌入酱汁。")],
      tx("흰쌀밥과 김", "Steamed rice and roasted seaweed", "白ご飯と韓国のり", "米饭和烤海苔"),
      tx("생갑각류 메뉴이며 간이 강하니, 생식이 어렵다면 다른 메뉴를 고르세요.", "This is raw shellfish and strongly seasoned; choose another dish if you avoid raw seafood.", "生の甲殻類で味も濃いため、生食を避ける場合は別の料理を選んでください。", "这是生甲壳类且口味重，如不吃生海鲜请选择其他菜。"),
    ),
  },
  {
    nameKo: "마라탕", nameEn: "Mala Soup", aliases: ["마라탕면", "Malatang"], category: "중식", spiceLevel: 4,
    description: "고른 재료를 얼얼하고 매운 마라 국물에 끓여 먹는 선택형 메뉴예요.",
    cultureGuide: guide(
      tx("혀가 얼얼한 화자오 향과 고추 매운맛", "Numbing Sichuan pepper with chili heat", "花椒のしびれと唐辛子の辛さ", "花椒麻味与辣椒辣味"),
      tx("선택한 채소·면·고기에 따라 식감이 다양해요", "Texture varies with the vegetables, noodles, and meat you choose", "選ぶ野菜・麺・肉によって食感が変わる", "口感随所选蔬菜、面和肉变化"),
      tx("재료를 직접 고르는 얼얼한 중국식 매운 전골", "A numbing spicy Chinese hot pot built from ingredients you choose", "具材を自分で選ぶ、しびれる辛さの中国風鍋", "自选食材的麻辣中国汤锅"),
      [tx("바구니에 재료를 담아 무게로 주문하고, 맵기와 국물 종류를 선택해요.", "Choose ingredients in a basket, pay by weight, then select the broth and spice level.", "かごに具材を選び、重さで注文して、スープと辛さを指定します。", "把食材放入篮中按重量计价，再选汤底和辣度。")],
      tx("볶음밥이나 달지 않은 음료", "Fried rice or an unsweetened drink", "炒飯、または甘くない飲み物", "炒饭或无糖饮料"),
    ),
  },
  {
    nameKo: "짜장면", nameEn: "Noodles in Black Bean Sauce", aliases: ["자장면", "Jajangmyeon"], category: "중식", spiceLevel: 0,
    description: "춘장으로 만든 달고 짭짤한 검은 소스에 면을 비벼 먹는 한국식 중화면이에요.",
    cultureGuide: guide(
      tx("달고 짭짤하며 볶은 춘장의 고소한 맛", "Sweet, salty, and savory roasted black-bean sauce", "甘じょっぱく、炒めた春醤のコク", "甜咸并有炒春酱的醇厚味"),
      tx("부드럽고 탄력 있는 면에 걸쭉한 소스", "Springy noodles coated in a thick sauce", "弾力のある麺に濃いソース", "筋道面条裹浓稠酱汁"),
      tx("더 달고 진한 한국식 흑두장 비빔면", "A sweeter, thicker Korean take on black-bean-sauce noodles", "より甘く濃厚な韓国式ジャージャー麺", "更甜更浓的韩式炸酱面"),
      [tx("소스가 면 전체에 묻도록 젓가락으로 충분히 비벼 먹어요.", "Mix thoroughly with chopsticks until every noodle is coated.", "麺全体にたれが絡むまで、箸でよく混ぜます。", "用筷子充分拌匀，让每根面都裹上酱。")],
      tx("단무지와 탕수육", "Pickled radish and tangsuyuk", "たくあんとタンスユク", "腌萝卜和糖醋肉"),
    ),
  },
  {
    nameKo: "짬뽕", nameEn: "Spicy Seafood Noodle Soup", aliases: ["해물짬뽕", "Jjamppong"], category: "중식", spiceLevel: 4,
    description: "해산물과 채소를 센 불에 볶아 매운 붉은 국물과 면을 더한 한국식 중화면이에요.",
    cultureGuide: guide(
      tx("얼큰하고 불향이 나며 해산물 감칠맛이 진해요", "Spicy, smoky, and rich in seafood umami", "辛く香ばしく、海鮮の旨味が濃い", "香辣带锅气，海鲜鲜味浓"),
      tx("탄력 있는 면과 다양한 해산물·채소", "Springy noodles with varied seafood and vegetables", "弾力のある麺と多様な海鮮・野菜", "筋道面条配多种海鲜蔬菜"),
      tx("불향을 더한 매운 해산물 라멘", "A smoky, spicy seafood noodle soup", "香ばしさのある辛い海鮮ラーメン", "带锅气的辣海鲜汤面"),
      [tx("국물이 매우 뜨거우니 면부터 조금씩 먹고 단무지를 곁들여요.", "The broth is very hot; start with small bites of noodles and alternate with pickled radish.", "スープが熱いので、麺から少しずつ食べ、たくあんを添えます。", "汤很烫，先小口吃面，配腌萝卜。")],
      tx("군만두 또는 탕수육", "Fried dumplings or tangsuyuk", "焼き餃子、またはタンスユク", "煎饺或糖醋肉"),
    ),
  },
  {
    nameKo: "탕수육", nameEn: "Sweet and Sour Pork", aliases: ["찹쌀탕수육", "Tangsuyuk"], category: "중식", spiceLevel: 0,
    description: "튀긴 돼지고기에 새콤달콤한 소스를 곁들이는 한국식 중화요리예요.",
    cultureGuide: guide(
      tx("새콤달콤한 소스와 담백한 튀김", "Sweet-sour sauce with mild fried pork", "甘酸っぱいたれと淡白な豚肉の揚げ物", "酸甜酱汁配清淡炸猪肉"),
      tx("겉은 바삭하고 고기는 쫄깃하거나 부드러워요", "Crisp coating with chewy or tender pork", "衣はカリッと、肉は弾力があるか柔らかい", "外脆，猪肉有嚼劲或柔嫩"),
      tx("소스를 따로 내기도 하는 한국식 스위트앤사워 포크", "Korean sweet-and-sour pork, often with sauce served separately", "たれを別添えにすることも多い韓国式酢豚", "常把酱汁另上的韩式糖醋肉"),
      [tx("바삭함을 원하면 소스를 따로 두고 한 점씩 찍어 먹어요.", "For maximum crunch, keep the sauce separate and dip each piece.", "カリカリ感を保つなら、たれを別にして一切れずつつけます。", "想保持酥脆，可把酱汁分开逐块蘸。")],
      tx("짜장면 또는 짬뽕", "Jajangmyeon or jjamppong", "ジャージャー麺、またはチャンポン", "炸酱面或辣海鲜面"),
    ),
  },
];

export const POPULAR_DISH_KNOWLEDGE: DishKnowledgeRecord[] = definitions.map((definition) => ({
  id: dishKnowledgeId(definition.nameKo),
  normalizedName: normalizeDishName(definition.nameKo),
  normalizedAliases: [...new Set(definition.aliases.map(normalizeDishName).filter(Boolean))],
  nameKo: definition.nameKo,
  nameEn: definition.nameEn,
  category: definition.category,
  description: definition.description,
  typicalSpiceLevel: definition.spiceLevel,
  typicalIngredients: [],
  cultureGuide: definition.cultureGuide,
  source: "curated",
  localizationStatus: "review-needed",
  firstSeenAt: GENERATED_AT,
  lastSeenAt: GENERATED_AT,
  observationCount: 0,
}));

const popularByLookupKey = new Map(POPULAR_DISH_KNOWLEDGE.flatMap((record) => (
  [record.normalizedName, ...record.normalizedAliases].map((key) => [key, record] as const)
)));

export function popularDishKnowledgeForName(name: string): DishKnowledgeRecord | undefined {
  return popularByLookupKey.get(normalizeDishName(name));
}
