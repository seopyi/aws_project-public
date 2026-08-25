import type { KakaoPlace } from "@/lib/restaurant-types";
import type {
  MenuItem,
  ScanCuisineId,
  ScanPlaceMatchSignal,
  ScanPlaceMatchSummary,
  ScanPlaceReference,
  ScanRestaurantHints,
} from "@/lib/types";

export const SCAN_PLACE_CONFIRMATION_RADIUS_METERS = 150;

type CuisineRule = {
  id: ScanCuisineId;
  menuKeywords: string[];
  kakaoKeywords: string[];
};

const CUISINE_RULES: CuisineRule[] = [
  { id: "barbecue", menuKeywords: ["삼겹살", "목살", "갈비", "곱창", "막창", "고기구이"], kakaoKeywords: ["육류,고기요리", "삼겹살", "갈비", "곱창", "고기집", "고깃집"] },
  { id: "chicken", menuKeywords: ["치킨", "닭강정", "통닭", "후라이드", "양념치킨"], kakaoKeywords: ["치킨", "닭강정", "통닭"] },
  { id: "fast-food", menuKeywords: ["햄버거", "버거", "샌드위치", "핫도그"], kakaoKeywords: ["패스트푸드", "햄버거", "샌드위치", "핫도그"] },
  { id: "cafe", menuKeywords: ["커피", "아메리카노", "라떼", "에이드", "케이크", "디저트", "크루아상", "베이커리"], kakaoKeywords: ["카페", "디저트", "제과,베이커리", "베이커리", "커피"] },
  { id: "western", menuKeywords: ["파스타", "스파게티", "리조또", "스테이크", "피자", "뇨끼", "라자냐", "pasta", "risotto", "steak", "pizza"], kakaoKeywords: ["양식", "이탈리안", "파스타", "스테이크", "피자"] },
  { id: "chinese", menuKeywords: ["짜장", "자장", "짬뽕", "탕수육", "깐풍", "마라", "양꼬치", "딤섬"], kakaoKeywords: ["중식", "중국요리", "짜장", "짬뽕", "마라", "양꼬치", "딤섬"] },
  { id: "japanese", menuKeywords: ["초밥", "스시", "사시미", "우동", "소바", "라멘", "돈카츠", "돈까스", "오코노미야키"], kakaoKeywords: ["일식", "초밥", "스시", "회", "우동", "라멘", "돈까스"] },
  { id: "asian", menuKeywords: ["쌀국수", "팟타이", "반미", "커리", "탄두리", "난", "똠얌"], kakaoKeywords: ["아시아음식", "동남아음식", "베트남음식", "태국음식", "인도음식", "쌀국수"] },
  { id: "korean", menuKeywords: ["순두부", "김치찌개", "된장찌개", "제육", "비빔밥", "국밥", "냉면", "불고기", "전골", "보쌈", "족발", "감자탕"], kakaoKeywords: ["한식", "찌개", "국밥", "냉면", "한정식"] },
];

const MENU_COMBINATION_RULES: { cuisine: ScanCuisineId; menu: string[]; place: string[] }[] = [
  { cuisine: "western", menu: ["파스타", "스파게티", "리조또", "뇨끼", "라자냐"], place: ["이탈리안", "파스타", "스파게티"] },
  { cuisine: "western", menu: ["피자"], place: ["피자", "이탈리안"] },
  { cuisine: "chinese", menu: ["짜장", "자장", "짬뽕", "탕수육"], place: ["중식", "중국요리", "짜장", "짬뽕"] },
  { cuisine: "chinese", menu: ["마라"], place: ["마라", "중식", "중국요리"] },
  { cuisine: "japanese", menu: ["초밥", "스시", "사시미"], place: ["초밥", "스시", "회", "일식"] },
  { cuisine: "japanese", menu: ["우동", "소바", "라멘"], place: ["우동", "소바", "라멘", "일식"] },
  { cuisine: "korean", menu: ["순두부", "김치찌개", "된장찌개"], place: ["찌개", "순두부", "한식"] },
  { cuisine: "korean", menu: ["국밥", "감자탕"], place: ["국밥", "감자탕", "한식"] },
  { cuisine: "barbecue", menu: ["삼겹살", "목살", "갈비"], place: ["고기", "삼겹살", "갈비", "육류"] },
  { cuisine: "cafe", menu: ["커피", "라떼", "케이크", "에이드"], place: ["카페", "커피", "디저트"] },
  { cuisine: "chicken", menu: ["치킨", "닭강정", "통닭"], place: ["치킨", "닭강정", "통닭"] },
];

export interface InferredScanCuisine {
  id: ScanCuisineId;
  score: number;
  matchedMenuCount: number;
}

export interface RankedScanPlaceCandidate {
  place: KakaoPlace;
  reference: ScanPlaceReference;
  match: ScanPlaceMatchSummary;
}

function normalized(value: string | undefined): string {
  return (value ?? "").normalize("NFKC").toLocaleLowerCase("ko-KR").replace(/[^\p{L}\p{N}]+/gu, "");
}

function phoneDigits(value: string | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function containsKeyword(text: string, keyword: string): boolean {
  return text.includes(normalized(keyword));
}

export function inferScanCuisine(menus: MenuItem[]): InferredScanCuisine | undefined {
  const scores = new Map<ScanCuisineId, { score: number; matchedMenus: Set<string> }>();
  for (const menu of menus) {
    const nameText = normalized(`${menu.name} ${menu.nameEn}`);
    const categoryText = normalized(menu.category);
    for (const rule of CUISINE_RULES) {
      const nameMatch = rule.menuKeywords.some((keyword) => containsKeyword(nameText, keyword));
      const categoryMatch = rule.kakaoKeywords.some((keyword) => containsKeyword(categoryText, keyword));
      if (!nameMatch && !categoryMatch) continue;
      const current = scores.get(rule.id) ?? { score: 0, matchedMenus: new Set<string>() };
      current.score += (nameMatch ? 2 : 0) + (categoryMatch ? 3 : 0);
      current.matchedMenus.add(menu.id);
      scores.set(rule.id, current);
    }
  }
  const winner = [...scores.entries()].sort((a, b) => b[1].score - a[1].score || b[1].matchedMenus.size - a[1].matchedMenus.size)[0];
  return winner ? { id: winner[0], score: winner[1].score, matchedMenuCount: winner[1].matchedMenus.size } : undefined;
}

export function scanPlaceReference(place: KakaoPlace, match?: ScanPlaceMatchSummary): ScanPlaceReference {
  return {
    id: place.id,
    placeName: place.placeName,
    categoryName: place.categoryName,
    addressName: place.addressName,
    roadAddressName: place.roadAddressName,
    distanceMeters: place.distanceMeters,
    placeUrl: place.placeUrl,
    ...(match ? { match } : {}),
  };
}

function identityMatch(place: KakaoPlace, hints: ScanRestaurantHints | undefined): { score: number; signals: ScanPlaceMatchSignal[] } {
  if (!hints) return { score: 0, signals: [] };
  let score = 0;
  const signals: ScanPlaceMatchSignal[] = [];
  const hintedPhone = phoneDigits(hints.phoneText);
  const placePhone = phoneDigits(place.phone);
  if (hintedPhone.length >= 8 && hintedPhone === placePhone) {
    score = 50;
    signals.push("phone");
  }

  const hintedName = normalized(hints.nameText);
  const placeName = normalized(place.placeName);
  if (hintedName.length >= 2 && placeName.length >= 2) {
    if (hintedName === placeName) {
      score = Math.max(score, 45);
      signals.push("restaurant-name");
    } else if (Math.min(hintedName.length, placeName.length) >= 3 && (hintedName.includes(placeName) || placeName.includes(hintedName))) {
      score = Math.max(score, 35);
      signals.push("restaurant-name");
    }
  }

  const hintedAddress = normalized(hints.addressText);
  const placeAddress = normalized(`${place.roadAddressName} ${place.addressName}`);
  if (hintedAddress.length >= 5 && placeAddress.length >= 5 && (hintedAddress.includes(placeAddress) || placeAddress.includes(hintedAddress))) {
    score = Math.max(score, 30);
    signals.push("address");
  }
  return { score, signals };
}

function placeMatchesCuisine(place: KakaoPlace, cuisine: ScanCuisineId): boolean {
  const placeText = normalized(`${place.categoryName} ${place.placeName}`);
  const rule = CUISINE_RULES.find((candidate) => candidate.id === cuisine);
  return Boolean(rule?.kakaoKeywords.some((keyword) => containsKeyword(placeText, keyword)));
}

function menuCombinationScore(place: KakaoPlace, menus: MenuItem[], cuisine: ScanCuisineId | undefined): number {
  if (!cuisine) return 0;
  const menuText = normalized(menus.map((menu) => `${menu.name} ${menu.nameEn}`).join(" "));
  const placeText = normalized(`${place.placeName} ${place.categoryName}`);
  const matched = MENU_COMBINATION_RULES.some((rule) => rule.cuisine === cuisine
    && rule.menu.some((keyword) => containsKeyword(menuText, keyword))
    && rule.place.some((keyword) => containsKeyword(placeText, keyword)));
  if (matched) return 15;
  const directMenuMatch = menus.some((menu) => {
    const menuName = normalized(menu.name);
    return menuName.length >= 2 && placeText.includes(menuName);
  });
  return directMenuMatch ? 10 : 0;
}

function confidence(match: ScanPlaceMatchSummary["breakdown"], total: number): ScanPlaceMatchSummary["confidence"] {
  if (match.identity >= 45 || total >= 70) return "high";
  if (match.identity >= 30 || total >= 40) return "medium";
  return "low";
}

/** 150m 안 후보를 상호·전화번호·주소, 메뉴 추론 업종, 메뉴 조합, 거리 순으로 점수화한다. */
export function rankScanPlaceCandidates(
  places: KakaoPlace[],
  menus: MenuItem[],
  hints?: ScanRestaurantHints,
  radiusMeters = SCAN_PLACE_CONFIRMATION_RADIUS_METERS,
): RankedScanPlaceCandidate[] {
  const inferred = inferScanCuisine(menus);
  return places
    .filter((place) => Number.isFinite(place.distanceMeters) && place.distanceMeters <= radiusMeters)
    .map((place) => {
      const identity = identityMatch(place, hints);
      const cuisine = inferred && placeMatchesCuisine(place, inferred.id) ? 25 : 0;
      const menuCombination = menuCombinationScore(place, menus, inferred?.id);
      const distance = Math.max(0, Math.round((1 - place.distanceMeters / radiusMeters) * 10));
      const breakdown = { identity: identity.score, cuisine, menuCombination, distance };
      const score = identity.score + cuisine + menuCombination + distance;
      const signals: ScanPlaceMatchSignal[] = [...identity.signals];
      if (cuisine) signals.push("cuisine");
      if (menuCombination) signals.push("menu-combination");
      signals.push("distance");
      const match: ScanPlaceMatchSummary = {
        score,
        confidence: confidence(breakdown, score),
        ...(inferred ? { inferredCuisine: inferred.id } : {}),
        signals: [...new Set(signals)],
        breakdown,
      };
      return { place, match, reference: scanPlaceReference(place, match) };
    })
    .sort((a, b) => b.match.score - a.match.score
      || b.match.breakdown.identity - a.match.breakdown.identity
      || a.place.distanceMeters - b.place.distanceMeters);
}

/** 점수가 가장 높은 한 곳만 질문하며, 사용자가 확인하기 전에는 자동 연결하지 않는다. */
export function bestScanPlaceCandidate(
  places: KakaoPlace[],
  menus: MenuItem[],
  hints?: ScanRestaurantHints,
  radiusMeters = SCAN_PLACE_CONFIRMATION_RADIUS_METERS,
): ScanPlaceReference | undefined {
  return rankScanPlaceCandidates(places, menus, hints, radiusMeters)[0]?.reference;
}

/** 기존 호출부를 위한 순수 거리 후보 선택. 새 촬영 연결에는 bestScanPlaceCandidate를 사용한다. */
export function nearestScanPlaceCandidate(places: KakaoPlace[], radiusMeters = SCAN_PLACE_CONFIRMATION_RADIUS_METERS): ScanPlaceReference | undefined {
  const nearest = [...places]
    .filter((place) => Number.isFinite(place.distanceMeters) && place.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  return nearest ? scanPlaceReference(nearest) : undefined;
}
