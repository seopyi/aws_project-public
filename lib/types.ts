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

export interface Ingredient {
  name: string;
  nameEn: string;
  allergens?: Allergen[];
  /** WHO/IUIS 식품 원천 ID. 공식 19종 밖의 식품은 정확히 확인된 경우에만 기록한다. */
  foodAllergens?: string[];
  violates?: Diet[];
}

export interface VerificationClaim {
  key: string;
  questionKo: string;
  questionEn: string;
  ingredientIfYes: Ingredient;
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
  verificationClaim?: VerificationClaim;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface Profile {
  language: "ko" | "en";
  allergies: Allergen[];
  foodAllergens?: string[];
  foodProteins?: SelectedFoodProtein[];
  iuisAllergens?: SelectedIuisAllergen[];
  diets: Diet[];
  accessibilityMode: boolean;
}

export interface SelectedFoodProtein {
  sourceId: string;
  name: string;
  biochemicalName: string;
  isoName?: string;
  sourceSpecies?: string;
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

export interface SelectedIuisAllergen {
  allergen: Allergen;
  name: string;
  biochemicalName: string;
  isoName?: string;
  sourceSpecies?: string;
}

export interface JudgedMenu extends MenuItem {
  verdict: Verdict;
  reasons: string[];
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

export interface RuntimeState {
  menus: MenuItem[];
  questions: Question[];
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
