import catalogJson from "@/data/generated/franchise-allergen-catalog.json";
import { ALLERGEN_BY_ID } from "@/data/allergens";
import { normalizeDishName } from "@/lib/dish-knowledge";
import { popularDishKnowledgeForName } from "@/data/popular-dish-guides";
import type {
  Allergen,
  Diet,
  MenuDisclosureSourceType,
  MenuItem,
  ScanRestaurantHints,
  EvidenceLevel,
} from "@/lib/types";
import type { KakaoPlace } from "@/lib/restaurant-types";

interface FranchiseCatalogMenu {
  id: string;
  category: string;
  nameKo: string;
  nameEn: string;
  rawAllergenText: string;
  allergens: string[];
}

interface FranchiseCatalogBrand {
  id: string;
  nameKo: string;
  nameEn: string;
  sourceType: MenuDisclosureSourceType;
  sourceUrl: string | null;
  sourceLabels: string[];
  collectedAt: string | null;
  menus: FranchiseCatalogMenu[];
}

interface FranchiseCatalog {
  meta: {
    generatedAt: string;
    sourceFileName: string;
    selectedBrandCount: number;
    menuCount: number;
    safetyBoundary: string;
  };
  brands: FranchiseCatalogBrand[];
}

export interface FranchiseBranchDisclosure {
  brandId: string;
  brandName: string;
  brandNameEn: string;
  sourceType: MenuDisclosureSourceType;
  sourceUrl?: string;
  dataAsOf: string;
  evidenceLevel: EvidenceLevel;
  menus: MenuItem[];
}

export const FRANCHISE_ALLERGEN_CATALOG = catalogJson as unknown as FranchiseCatalog;

const BRAND_ALIASES: Record<string, string[]> = {
  "hosigi-two-chickens": ["호식이두마리치킨", "호식이", "hosigi", "hosigitwochickens"],
  momstouch: ["맘스터치", "momstouch", "mom'stouch", "momstouchkorea"],
  "rolling-pasta": ["롤링파스타", "rollingpasta"],
  "dominos-korea": ["도미노피자", "도미노", "domino'spizza", "dominospizza", "dominoskorea"],
  "sulbing-korea": ["설빙", "sulbing", "sulbingkorea"],
};

const DISCLOSURE_CROSS_CONTACT = "브랜드 알레르기 자료는 매장 조리기구·제조환경의 교차접촉을 포함하지 않을 수 있습니다.";
const VERIFIED_DISCLOSURE_TYPES = new Set<MenuDisclosureSourceType>([
  "official-url",
  "official-capture",
  "official-provided-workbook",
]);

function isAllergen(value: string): value is Allergen {
  return ALLERGEN_BY_ID.has(value as Allergen);
}

function dietViolations(allergen: Allergen): Diet[] {
  if (allergen === "pork") return ["halal", "vegetarian", "vegan", "no-pork"];
  if (allergen === "beef") return ["vegetarian", "vegan", "no-beef"];
  if (["chicken", "mackerel", "crab", "shrimp", "squid", "shellfish"].includes(allergen)) return ["vegetarian", "vegan"];
  if (["egg", "milk"].includes(allergen)) return ["vegan"];
  return [];
}

function disclosureLabel(brand: FranchiseCatalogBrand): string {
  if (brand.sourceType === "official-url") return `${brand.nameKo} 공식 알레르기 페이지`;
  if (brand.sourceType === "official-capture") return `${brand.nameKo} 공식 알레르기표 캡처`;
  if (brand.sourceType === "official-provided-workbook") return `${brand.nameKo} 공식 제공 알레르기표 구조화본`;
  if (brand.sourceType === "user-provided-workbook") return `${brand.nameKo} 제공 엑셀 알레르기표 구조화본`;
  return `${brand.nameKo} 제공 이미지 알레르기표 구조화본`;
}

function catalogMenuToMenuItem(brand: FranchiseCatalogBrand, menu: FranchiseCatalogMenu): MenuItem {
  const allergens = menu.allergens.filter(isAllergen);
  const dataAsOf = brand.collectedAt ?? FRANCHISE_ALLERGEN_CATALOG.meta.generatedAt.slice(0, 10);
  const experience = popularDishKnowledgeForName(menu.nameKo);
  return {
    id: `franchise-${menu.id}`,
    storeId: `franchise:${brand.id}`,
    name: menu.nameKo,
    nameEn: menu.nameEn || menu.nameKo,
    price: 0,
    category: menu.category || "메뉴",
    description: VERIFIED_DISCLOSURE_TYPES.has(brand.sourceType)
      ? `${brand.nameKo} 공식 자료에서 알레르기 유발물질이 표시된 메뉴예요. 가격과 현재 판매 여부는 매장에서 확인해 주세요.`
      : `${brand.nameKo} 제공 자료에서 알레르기 유발물질이 표시된 메뉴예요. 공식 원출처와 현재 판매 여부는 매장에서 확인해 주세요.`,
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: allergens.map((allergen) => {
      const taxon = ALLERGEN_BY_ID.get(allergen);
      const violates = dietViolations(allergen);
      return {
        name: taxon?.labelKo ?? allergen,
        nameEn: taxon?.labelEn ?? allergen,
        allergens: [allergen],
        ...(violates.length > 0 ? { violates } : {}),
      };
    }),
    crossContact: [DISCLOSURE_CROSS_CONTACT],
    ...(experience?.cultureGuide ? { cultureGuide: structuredClone(experience.cultureGuide) } : {}),
    provenance: {
      source: "franchise-disclosure",
      label: disclosureLabel(brand),
      dataAsOf,
      note: `표시 원문: ${menu.rawAllergenText || "알레르기 정보 없음"}. ${FRANCHISE_ALLERGEN_CATALOG.meta.safetyBoundary}`,
      sourceType: brand.sourceType,
      ...(brand.sourceUrl ? { sourceUrl: brand.sourceUrl } : {}),
      brandId: brand.id,
      brandName: brand.nameKo,
    },
  };
}

export function franchiseMenuItems(): MenuItem[] {
  return FRANCHISE_ALLERGEN_CATALOG.brands.flatMap((brand) => (
    brand.menus.map((menu) => catalogMenuToMenuItem(brand, menu))
  ));
}

export function franchiseDemoMenus(): MenuItem[] {
  const demoNames = new Set(["후라이드치킨", "간장치킨", "양념치킨", "청양고추마요치킨"]);
  return franchiseMenuItems().filter((menu) => (
    menu.provenance?.brandId === "hosigi-two-chickens" && demoNames.has(menu.name)
  ));
}

export function isSourceBackedFranchiseDisclosure(menu: MenuItem): boolean {
  return menu.provenance?.source === "franchise-disclosure"
    && Boolean(menu.provenance.sourceType)
    && VERIFIED_DISCLOSURE_TYPES.has(menu.provenance.sourceType as MenuDisclosureSourceType)
    && menu.ingredients.some((ingredient) => (ingredient.allergens?.length ?? 0) > 0);
}

function brandFromRestaurantHints(hints?: ScanRestaurantHints): FranchiseCatalogBrand | undefined {
  const normalizedHint = normalizeDishName(hints?.nameText ?? "");
  if (!normalizedHint) return undefined;
  return FRANCHISE_ALLERGEN_CATALOG.brands.find((brand) => (
    [brand.nameKo, brand.nameEn, ...(BRAND_ALIASES[brand.id] ?? [])]
      .map(normalizeDishName)
      .some((alias) => normalizedHint.includes(alias))
  ));
}

/** 실제 Kakao 상호에서 식별되는 브랜드 공개표를 찾는다. 지점 판매 메뉴라는 뜻은 아니다. */
export function franchiseDisclosureForPlaceName(placeName: string): FranchiseBranchDisclosure | undefined {
  const brand = brandFromRestaurantHints({ nameText: placeName });
  if (!brand) return undefined;
  return {
    brandId: brand.id,
    brandName: brand.nameKo,
    brandNameEn: brand.nameEn,
    sourceType: brand.sourceType,
    ...(brand.sourceUrl ? { sourceUrl: brand.sourceUrl } : {}),
    dataAsOf: brand.collectedAt ?? FRANCHISE_ALLERGEN_CATALOG.meta.generatedAt.slice(0, 10),
    evidenceLevel: VERIFIED_DISCLOSURE_TYPES.has(brand.sourceType) ? "official-brand" : "brand-reference-unverified",
    menus: brand.menus.map((menu) => catalogMenuToMenuItem(brand, menu)),
  };
}

export function franchiseDisclosureForBrandId(brandId: string): FranchiseBranchDisclosure | undefined {
  const brand = FRANCHISE_ALLERGEN_CATALOG.brands.find((candidate) => candidate.id === brandId);
  if (!brand) return undefined;
  return {
    brandId: brand.id,
    brandName: brand.nameKo,
    brandNameEn: brand.nameEn,
    sourceType: brand.sourceType,
    ...(brand.sourceUrl ? { sourceUrl: brand.sourceUrl } : {}),
    dataAsOf: brand.collectedAt ?? FRANCHISE_ALLERGEN_CATALOG.meta.generatedAt.slice(0, 10),
    evidenceLevel: VERIFIED_DISCLOSURE_TYPES.has(brand.sourceType) ? "official-brand" : "brand-reference-unverified",
    menus: brand.menus.map((menu) => catalogMenuToMenuItem(brand, menu)),
  };
}

/** 카카오 음식점 상호가 정규화한 브랜드명/별칭으로 시작할 때만 지점의 브랜드를 확정한다. */
export function franchiseDisclosureForExactKakaoPlace(place: KakaoPlace): FranchiseBranchDisclosure | undefined {
  if (!place.categoryName.includes("음식점")) return undefined;
  const normalizedPlaceName = normalizeDishName(place.placeName);
  const matched = FRANCHISE_ALLERGEN_CATALOG.brands
    .flatMap((brand) => [brand.nameKo, brand.nameEn, ...(BRAND_ALIASES[brand.id] ?? [])]
      .map((alias) => ({ brand, alias: normalizeDishName(alias) })))
    .filter(({ alias }) => alias && (normalizedPlaceName === alias || normalizedPlaceName.startsWith(alias)))
    .sort((left, right) => right.alias.length - left.alias.length)[0]?.brand;
  return matched ? franchiseDisclosureForBrandId(matched.id) : undefined;
}

function inferBrandFromMenuCombination(menus: MenuItem[]): FranchiseCatalogBrand | undefined {
  const observedNames = new Set(menus.map((menu) => normalizeDishName(menu.name)));
  const ranked = FRANCHISE_ALLERGEN_CATALOG.brands
    .map((brand) => ({
      brand,
      matches: brand.menus.filter((menu) => observedNames.has(normalizeDishName(menu.nameKo))).length,
    }))
    .sort((a, b) => b.matches - a.matches);
  if (!ranked[0] || ranked[0].matches < 2 || ranked[0].matches === ranked[1]?.matches) return undefined;
  return ranked[0].brand;
}

/** 상호 단서 또는 같은 브랜드의 메뉴 2개 이상이 정확 일치할 때만 공개표를 연결한다. */
export function enrichMenusWithFranchiseDisclosure(
  menus: MenuItem[],
  restaurantHints?: ScanRestaurantHints,
): MenuItem[] {
  const brand = brandFromRestaurantHints(restaurantHints) ?? inferBrandFromMenuCombination(menus);
  if (!brand) return menus;
  const disclosureByName = new Map(brand.menus.map((menu) => [normalizeDishName(menu.nameKo), menu]));
  return menus.map((menu) => {
    const matched = disclosureByName.get(normalizeDishName(menu.name));
    if (!matched) return menu;
    const disclosure = catalogMenuToMenuItem(brand, matched);
    return {
      ...menu,
      ingredients: disclosure.ingredients,
      crossContact: disclosure.crossContact,
      provenance: disclosure.provenance,
    };
  });
}
