export type Allergen =
  | "egg"
  | "milk"
  | "buckwheat"
  | "peanut"
  | "soy"
  | "wheat"
  | "mackerel"
  | "crab"
  | "shrimp"
  | "pork"
  | "peach"
  | "tomato"
  | "sulfites"
  | "walnut"
  | "chicken"
  | "beef"
  | "squid"
  | "shellfish"
  | "pine-nut";
export type Diet = "halal" | "vegetarian" | "vegan" | "no-pork" | "no-beef";
export type Verdict = "safe" | "ask" | "avoid";
export type AppLanguage = "ko" | "en" | "ja" | "zh";

/**
 * 판정에 사용한 데이터가 실제 매장과 얼마나 직접 연결되어 있는지 나타낸다.
 * 숫자 점수로 합치지 않는 이유는 "공식이지만 지점 판매 여부는 모름"처럼
 * 서로 다른 한계를 하나의 정확도처럼 오해하게 만들지 않기 위해서다.
 */
export type EvidenceLevel =
  | "restaurant-verified"
  | "official-brand"
  | "brand-reference-unverified"
  | "public-menu-only"
  | "generic-dish-reference"
  | "category-only"
  | "unknown";

export type EvidenceConflictScope = "branch-confirmed" | "brand-disclosed" | "reference-only" | "none";

export interface EvidenceCapabilities {
  canCompareKnownConflicts: boolean;
  canSuggestCandidate: boolean;
  canClaimBranchAvailability: boolean;
  requiresStaffConfirmation: true;
  conflictScope: EvidenceConflictScope;
}

export interface EvidenceAssessment {
  level: EvidenceLevel;
  labelKo: string;
  limitationKo: string;
  capabilities: EvidenceCapabilities;
}

/**
 * 재료의 알레르겐을 무엇이 정했는지 나타낸다.
 * `ai-estimate`만 AI 추정이고 나머지는 전부 기준 데이터 대조 결과다.
 */
export type IngredientAllergenSource =
  | "rda-menugen"
  | "reference-db"
  | "ingredient-db"
  | "taxonomy"
  | "ai-estimate";

export interface Ingredient {
  name: string;
  nameEn: string;
  /** 판정에 사용하는 알레르겐. 기준 데이터가 이 재료를 알면 AI 추정을 대체한다. */
  allergens?: Allergen[];
  /** 위 목록을 확정한 근거. 미지정은 기존 큐레이션 데이터를 뜻한다. */
  allergenSource?: IngredientAllergenSource;
  /** 근거로 남길 사람이 읽는 설명. 화면에서 "왜 이렇게 판단했는지" 표시에 쓴다. */
  allergenSourceDetail?: string;
  /**
   * 기준 데이터가 확인하지 못한 AI 주장 알레르겐이다.
   * 버리지 않고 남겨서 `avoid` 대신 `ask`를 유발하는 데만 사용한다.
   */
  unverifiedAllergens?: Allergen[];
  /** WHO/IUIS 식품 원천 ID. 공식 19종 밖의 식품은 정확히 확인된 경우에만 기록한다. */
  foodAllergens?: string[];
  violates?: Diet[];
}

export interface VerificationClaim {
  key: string;
  questionKo: string;
  questionEn: string;
  questionJa?: string;
  questionZh?: string;
  ingredientIfYes: Ingredient;
}

export interface LocalizedText {
  ko: string;
  en: string;
  ja?: string;
  zh?: string;
}

export type FoodReferenceRegion = "global" | "us" | "jp" | "cn";

export type KFoodLocale = "ko" | "en" | "ja" | "zh-CN" | "zh-TW";
export type KFoodLocalizationStatus = "source" | "official" | "review-needed";

export interface KFoodLocalizedContent {
  name: string;
  description: string;
}

export interface KFoodOfficialMenu {
  id: string;
  category: string;
  romanization: string;
  translations: Record<KFoodLocale, KFoodLocalizedContent>;
}

export interface KFoodRecipeIngredient {
  sequence: number;
  nameKo: string;
  quantity?: string;
  roleCode?: string;
  role?: string;
}

export interface KFoodRecipeRecord {
  id: string;
  nameKo: string;
  summaryKo: string;
  cuisine: string;
  dishType: string;
  cookingTimeMinutes?: number;
  caloriesKcal?: number;
  servings?: number;
  difficulty: string;
  ingredientCategory?: string;
  estimatedCostKrw?: number;
  ingredients: KFoodRecipeIngredient[];
  officialMenuId?: string;
  translationStatus: "official" | "review-needed";
}

export interface KFoodCatalog {
  meta: {
    schemaVersion: number;
    generatedAt: string;
    officialMenuCount: number;
    recipeCount: number;
    recipeUniqueNameCount: number;
    sourceIngredientRowCount: number;
    linkedIngredientRowCount: number;
    orphanIngredientRowCount: number;
    orphanRecipeIdCount: number;
    exactMatchedRecipeCount: number;
    exactMatchedUniqueNameCount: number;
    sources: { fileName: string; sha256: string }[];
  };
  officialMenus: KFoodOfficialMenu[];
  recipes: KFoodRecipeRecord[];
}

export type MenuKnowledgeSource = "curated-demo" | "ai-menu-scan" | "franchise-disclosure";
export type MenuDisclosureSourceType =
  | "official-url"
  | "official-capture"
  | "official-provided-workbook"
  | "user-provided-image"
  | "user-provided-workbook";
export type DishKnowledgeSource = "curated" | "ai-generated";

export interface MenuCultureGuide {
  taste: LocalizedText;
  texture: LocalizedText;
  similarTo: LocalizedText;
  similarToByRegion?: Partial<Record<FoodReferenceRegion, LocalizedText>>;
  howToEat: LocalizedText[];
  pairing: LocalizedText;
  orderTip?: LocalizedText;
}

export interface MenuDataProvenance {
  source: MenuKnowledgeSource;
  label: string;
  dataAsOf: string;
  note: string;
  sourceType?: MenuDisclosureSourceType;
  sourceUrl?: string;
  brandId?: string;
  brandName?: string;
}

/**
 * 여러 식당에서 재사용하는 대표 음식 지식이다.
 * typicalIngredients와 typicalSpiceLevel은 특정 매장의 실제 레시피가 아니다.
 */
export interface DishKnowledgeRecord {
  id: string;
  normalizedName: string;
  /** OCR 표기·브랜드 약칭처럼 같은 음식을 가리키는 정규화 검색 키다. */
  normalizedAliases: string[];
  nameKo: string;
  nameEn: string;
  category: string;
  description: string;
  typicalSpiceLevel: number;
  typicalIngredients: Ingredient[];
  cultureGuide?: MenuCultureGuide;
  source: DishKnowledgeSource;
  localizationStatus: "official" | "review-needed";
  firstSeenAt: string;
  lastSeenAt: string;
  observationCount: number;
}

export interface MenuDishKnowledgeReference {
  id: string;
  source: DishKnowledgeSource;
  localizationStatus: DishKnowledgeRecord["localizationStatus"];
  reused: boolean;
  /** 추가 AI 호출 없이 바로 쓸 수 있는지, 사용자가 상세 확인을 선택할 수 있는지 표시한다. */
  enrichmentStatus?: "ready" | "available" | "recognition-review";
}

export interface MenuItem {
  id: string;
  storeId: string;
  name: string;
  nameEn: string;
  price: number;
  category: string;
  description: string;
  emoji: string;
  spiceLevel: number;
  ingredients: Ingredient[];
  crossContact: string[];
  cultureGuide?: MenuCultureGuide;
  dishKnowledge?: MenuDishKnowledgeReference;
  provenance?: MenuDataProvenance;
  verificationClaim?: VerificationClaim;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface Profile {
  language: AppLanguage;
  allergies: Allergen[];
  foodAllergens?: string[];
  diets: Diet[];
  accessibilityMode: boolean;
  /** 이 기기에 프로필을 보관할 일수. 여행 기간에 맞춰 사용자가 정한다. */
  tripDays?: number;
}

export type FoodAllergenGroupId = "nuts-seeds" | "legumes" | "grains" | "fruit-vegetable" | "major-foods";
export type MajorFoodSubgroupId = "eggs-dairy" | "fish-crustacean" | "meat" | "mollusk-shellfish" | "other";

export interface FoodAllergenSource {
  id: string;
  group: FoodAllergenGroupId;
  subgroup?: MajorFoodSubgroupId;
  labelKo: string;
  labelEn: string;
  icon: string;
  aliasesKo: string[];
  commonNames: string[];
  officialAllergen?: Allergen;
  proteins: IuisProteinDetail[];
}

export interface FoodAllergenCatalog {
  meta: {
    schemaVersion: number;
    source: string;
    sourceFile: string;
    importedAt: string;
    sourceRows: number;
    foodExposureRows: number;
    sources: number;
    proteins: number;
    isoallergens: number;
  };
  sources: FoodAllergenSource[];
}

/**
 * 판정 근거는 완성된 문장이 아니라 코드와 값으로 남긴다.
 *
 * 규칙 엔진은 사용자의 언어를 모른 채 같은 입력에 같은 결과만 내고,
 * 사람이 읽을 문구는 화면이 앱 언어로 고른다. 서버가 만든 한국어 문장이
 * 영어·일본어·중국어 화면에 그대로 노출되지 않게 하는 경계이기도 하다.
 */
export type MenuReason =
  /** 선택한 알레르기·세부 식품·식이 조건과 겹치는 재료가 명시돼 있다. */
  | { code: "ingredient-conflict"; ingredient: string; ingredientEn: string }
  /** 공식 19종 밖의 세부 식품이 재료에 명시돼 있다. */
  | { code: "food-allergen-conflict"; foods: string[] }
  /** 기준 데이터가 확인하지 못한 AI 추정이라 회피가 아니라 확인 대상이다. */
  | { code: "unverified-estimate"; ingredient: string; ingredientEn: string; allergens: Allergen[] }
  /** 세부 식품 정보 자체가 메뉴에 없어 판단할 수 없다. */
  | { code: "extended-food-check-needed"; foods: string[] }
  /** 매장이 재료를 확인했고 선택 조건과 겹치지 않는다. */
  | { code: "store-verified" }
  /** 브랜드 공개 알레르기표에서 겹치는 항목을 찾지 못했다. */
  | { code: "brand-disclosure-no-conflict" }
  /** 매장이 확인해야 할 재료가 남아 있다. */
  | { code: "store-check-needed" }
  /** 아직 어떤 매장 검증도 없다. */
  | { code: "not-verified-yet" };

export interface JudgedMenu extends MenuItem {
  verdict: Verdict;
  reasons: MenuReason[];
  evidence: EvidenceAssessment;
}

export interface Question {
  id: string;
  storeId: string;
  menuId: string;
  textKo: string;
  textEn: string;
  status: "pending" | "answered";
  answer?: boolean;
  createdAt: string;
  answeredAt?: string;
}

export type StaffQuestionResponseMode = "yes-no" | "open";
export type PlaceReportAnswer = "yes" | "no" | "answered" | "unsure";
export type PlaceReportSourceMode = "fixture" | "live";
export type PlaceReportSignal = "single" | "consistent" | "mixed" | "descriptive";

/**
 * 직원에게 직접 들은 답변을 여행자가 기록한 이력이다.
 * 업주 인증이나 안전 검증으로 승격시키지 않으며 reporterHash는 공개 응답에서 제외한다.
 */
export interface PlaceQuestionReport {
  id: string;
  placeId: string;
  placeName: string;
  questionId: string;
  questionKo: string;
  questionEn: string;
  responseMode: StaffQuestionResponseMode;
  answer: PlaceReportAnswer;
  answerNote?: string;
  sourceMode: PlaceReportSourceMode;
  reporterHash: string;
  reportedAt: string;
  expiresAt: string;
}

export interface PlaceQuestionReportDraft {
  placeId: string;
  placeName: string;
  questionId: string;
  questionKo: string;
  questionEn: string;
  responseMode: StaffQuestionResponseMode;
  answer: PlaceReportAnswer;
  answerNote?: string;
  sourceMode: PlaceReportSourceMode;
  askedInPerson: true;
}

export interface RecentPlaceAnswer {
  answer: PlaceReportAnswer;
  answerNote?: string;
  reportedAt: string;
  sourceMode: PlaceReportSourceMode;
}

export interface PlaceQuestionReportSummary {
  questionId: string;
  questionKo: string;
  questionEn: string;
  responseMode: StaffQuestionResponseMode;
  reportCount: number;
  yesCount: number;
  noCount: number;
  answeredCount: number;
  unsureCount: number;
  signal: PlaceReportSignal;
  lastReportedAt: string;
  recentAnswers: RecentPlaceAnswer[];
}

export type ScanPlaceLinkStatus = "unlinked" | "candidate" | "confirmed" | "dismissed";

/** 메뉴판 이미지에서 실제로 읽힌 매장 단서다. 빈 값은 추정으로 채우지 않는다. */
export interface ScanRestaurantHints {
  nameText?: string;
  phoneText?: string;
  addressText?: string;
}

export type ScanCuisineId = "korean" | "chinese" | "japanese" | "western" | "barbecue" | "cafe" | "chicken" | "fast-food" | "asian";
export type ScanPlaceMatchSignal = "restaurant-name" | "phone" | "address" | "cuisine" | "menu-combination" | "distance";

export interface ScanPlaceMatchSummary {
  score: number;
  confidence: "high" | "medium" | "low";
  inferredCuisine?: ScanCuisineId;
  signals: ScanPlaceMatchSignal[];
  breakdown: {
    identity: number;
    cuisine: number;
    menuCombination: number;
    distance: number;
  };
}

export interface ScanPlaceReference {
  id: string;
  placeName: string;
  categoryName: string;
  addressName: string;
  roadAddressName: string;
  distanceMeters: number;
  placeUrl: string;
  match?: ScanPlaceMatchSummary;
}

/** 사진 원본과 좌표는 보관하지 않고 구조화한 메뉴·사진에서 읽힌 매장 단서·선택적으로 확인된 장소만 남긴다. */
export interface ScanObservation {
  id: string;
  observedAt: string;
  menus: MenuItem[];
  restaurantHints?: ScanRestaurantHints;
  placeLinkStatus: ScanPlaceLinkStatus;
  placeCandidate?: ScanPlaceReference;
  confirmedPlace?: ScanPlaceReference;
}

export interface RuntimeState {
  menus: MenuItem[];
  questions: Question[];
  placeReports: PlaceQuestionReport[];
  dishKnowledge: DishKnowledgeRecord[];
  scanObservations: ScanObservation[];
}

export type EvidenceSource = "vlm" | "menu" | "ingredient-db" | "rda-menugen" | "mfds-c002" | "restaurant";
export type Likelihood = "high" | "possible";

export interface AllergenEvidence {
  source: EvidenceSource;
  label: string;
  detail: string;
  confidence: number;
  observedAt?: string;
}

export interface IuisProteinDetail {
  allergenId?: string;
  name: string;
  biochemicalName: string;
  molecularMass?: string;
  sourceSpecies: string;
  commonName?: string;
  exposure?: "food" | "airway" | "contact" | "injection" | "unknown";
  allergenicity?: string;
  allergenicityReferences?: string[];
  isoallergens?: IuisIsoallergenDetail[];
  officialUrl: string;
  updatedAt?: string;
}

export interface IuisIsoallergenDetail {
  id?: string;
  name: string;
  oldNames?: string[];
  allergenicity?: string;
  allergenicityReferences?: string[];
  nucleotideAccession?: string;
  proteinAccession?: string;
  uniprotAccession?: string;
  pdbAccession?: string;
  updatedAt?: string;
}

export interface AllergenFinding {
  allergen: Allergen;
  code: number;
  labelKo: string;
  labelEn: string;
  likelihood: Likelihood;
  score: number;
  evidence: AllergenEvidence[];
  standardDetails: IuisProteinDetail[];
}

export interface DataSourceStatus {
  id: "rda-menugen" | "mfds-c002" | "who-iuis" | "ingredient-db" | "taxonomy";
  name: string;
  configured: boolean;
  reachable: boolean;
  healthy: boolean;
  mode: "live" | "fixture" | "built-in";
  message: string;
  recordCount?: number;
  checkedAt: string;
}

export interface AllergenAnalysis {
  dishName: string;
  findings: AllergenFinding[];
  sources: DataSourceStatus[];
  requiresRestaurantConfirmation: true;
  generatedAt: string;
}
