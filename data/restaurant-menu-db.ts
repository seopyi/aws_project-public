import type { KakaoPlace, RestaurantMenuDatabaseRecord } from "@/lib/restaurant-types";

const BASE_LATITUDE = 37.497942;
const BASE_LONGITUDE = 127.027621;

type FixturePlace = KakaoPlace & { keywords: string[] };

export const KAKAO_PLACE_FIXTURES: FixturePlace[] = [
  {
    id: "demo-pasta-a", placeName: "오후의 파스타", categoryName: "음식점 > 양식 > 이탈리안", phone: "02-555-1201",
    addressName: "서울 강남구 역삼동 821", roadAddressName: "서울 강남구 테헤란로 18길 12",
    longitude: 127.0302, latitude: 37.4991, placeUrl: "https://map.kakao.com/?q=%EC%98%A4%ED%9B%84%EC%9D%98%20%ED%8C%8C%EC%8A%A4%ED%83%80", distanceMeters: 320,
    keywords: ["파스타", "스파게티", "양식", "이탈리안"],
  },
  {
    id: "demo-pasta-b", placeName: "라구 테이블", categoryName: "음식점 > 양식 > 이탈리안", phone: "02-555-1202",
    addressName: "서울 강남구 역삼동 825", roadAddressName: "서울 강남구 강남대로94길 21",
    longitude: 127.0249, latitude: 37.4968, placeUrl: "https://map.kakao.com/?q=%EB%9D%BC%EA%B5%AC%20%ED%85%8C%EC%9D%B4%EB%B8%94", distanceMeters: 540,
    keywords: ["파스타", "스파게티", "양식", "이탈리안"],
  },
  {
    id: "demo-pasta-unlinked", placeName: "키친 베르데", categoryName: "음식점 > 양식", phone: "02-555-1203",
    addressName: "서울 강남구 서초동 1327", roadAddressName: "서울 서초구 서초대로77길 8",
    longitude: 127.0298, latitude: 37.4937, placeUrl: "https://map.kakao.com/?q=%ED%82%A4%EC%B9%9C%20%EB%B2%A0%EB%A5%B4%EB%8D%B0", distanceMeters: 700,
    keywords: ["파스타", "양식", "이탈리안"],
  },
  {
    id: "demo-soondubu", placeName: "강남 순두부마을", categoryName: "음식점 > 한식 > 두부요리", phone: "02-555-2201",
    addressName: "서울 강남구 역삼동 819", roadAddressName: "서울 강남구 테헤란로10길 7",
    longitude: 127.0291, latitude: 37.4984, placeUrl: "https://map.kakao.com/?q=%EA%B0%95%EB%82%A8%20%EC%88%9C%EB%91%90%EB%B6%80%EB%A7%88%EC%9D%84", distanceMeters: 320,
    keywords: ["순두부", "한식", "찌개", "음식점"],
  },
  {
    id: "demo-donkatsu", placeName: "정직한 돈까스", categoryName: "음식점 > 일식 > 돈까스", phone: "02-555-2202",
    addressName: "서울 강남구 역삼동 826", roadAddressName: "서울 강남구 봉은사로2길 16",
    longitude: 127.0252, latitude: 37.5001, placeUrl: "https://map.kakao.com/?q=%EC%A0%95%EC%A7%81%ED%95%9C%20%EB%8F%88%EA%B9%8C%EC%8A%A4", distanceMeters: 540,
    keywords: ["돈까스", "돈카츠", "일식", "음식점"],
  },
  {
    id: "demo-chinese", placeName: "홍운각", categoryName: "음식점 > 중식", phone: "02-555-2203",
    addressName: "서울 강남구 역삼동 830", roadAddressName: "서울 강남구 논현로85길 31",
    longitude: 127.0228, latitude: 37.4948, placeUrl: "https://map.kakao.com/?q=%ED%99%8D%EC%9A%B4%EA%B0%81", distanceMeters: 700,
    keywords: ["중식", "중국집", "짜장면", "짬뽕", "음식점"],
  },
  {
    id: "demo-yukhoe", placeName: "자매집", categoryName: "음식점 > 한식 > 육류", phone: "",
    addressName: "서울 종로구", roadAddressName: "서울 종로구",
    longitude: 127.0216, latitude: 37.5702, placeUrl: "https://map.kakao.com/?q=%EC%9E%90%EB%A7%A4%EC%A7%91", distanceMeters: 1200,
    keywords: ["육회", "한식"],
  },
];

export function fixtureKakaoPlaces(query: string, latitude: number, longitude: number): KakaoPlace[] {
  const normalized = query.trim().toLowerCase();
  const matched = KAKAO_PLACE_FIXTURES.filter((place) => !normalized || normalized === "음식점" || place.keywords.some((keyword) => normalized.includes(keyword) || keyword.includes(normalized)));
  const fallback = matched.length ? matched : KAKAO_PLACE_FIXTURES;
  const latitudeShift = latitude - BASE_LATITUDE;
  const longitudeShift = longitude - BASE_LONGITUDE;
  return fallback.map(({ keywords: _keywords, ...place }) => ({
    ...place,
    latitude: place.latitude + latitudeShift,
    longitude: place.longitude + longitudeShift,
  }));
}

export const RESTAURANT_MENU_DB: RestaurantMenuDatabaseRecord[] = [
  {
    kakaoPlaceId: "demo-pasta-a", storeName: "오후의 파스타", source: "매장 메뉴판 + 업주 확인", verifiedAt: "2026-08-18T10:30:00.000Z", evidenceLevel: "restaurant-verified",
    menus: [
      { id: "tomato-pasta", name: "토마토 파스타", nameEn: "Tomato Pasta", price: 14000, allergens: ["wheat", "tomato"], coverage: "complete", evidence: "업주 확인 레시피" },
      { id: "aglio-olio", name: "알리오 올리오", nameEn: "Aglio e Olio", price: 13500, allergens: ["wheat"], coverage: "complete", evidence: "업주 확인 레시피" },
      { id: "cream-pasta", name: "크림 파스타", nameEn: "Cream Pasta", price: 16000, allergens: ["milk", "wheat"], coverage: "complete", evidence: "우유·버터·파르미자노 사용" },
      { id: "rose-pasta", name: "새우 로제 파스타", nameEn: "Shrimp Rosé Pasta", price: 17000, allergens: ["milk", "shrimp", "wheat", "tomato"], coverage: "complete", evidence: "우유·새우 사용" },
      { id: "pesto-pasta", name: "바질 페스토 파스타", nameEn: "Basil Pesto Pasta", price: 16500, allergens: ["milk", "peanut", "walnut", "wheat"], foodAllergens: ["peanut", "walnut"], foodAllergenCoverage: "complete", coverage: "complete", evidence: "땅콩·호두 혼합 페스토 사용" },
    ],
  },
  {
    kakaoPlaceId: "demo-pasta-b", storeName: "라구 테이블", source: "매장 공개 메뉴 + 일부 원재료표", verifiedAt: "2026-08-16T08:10:00.000Z", evidenceLevel: "restaurant-verified",
    menus: [
      { id: "rose", name: "로제 파스타", nameEn: "Rosé Pasta", price: 15500, allergens: ["milk", "wheat", "tomato"], coverage: "complete", evidence: "제품 원재료표 확인" },
      { id: "vongole", name: "봉골레", nameEn: "Vongole", price: 16000, allergens: ["wheat", "shellfish"], coverage: "partial", evidence: "공개 메뉴 설명만 확인" },
      { id: "ragu", name: "소고기 라구", nameEn: "Beef Ragù", price: 17000, allergens: ["beef", "wheat", "tomato"], coverage: "complete", evidence: "업주 확인 레시피" },
    ],
  },
  {
    kakaoPlaceId: "demo-soondubu", storeName: "강남 순두부마을", source: "업주 등록 메뉴·원재료", verifiedAt: "2026-08-17T06:20:00.000Z", evidenceLevel: "restaurant-verified",
    menus: [
      { id: "plain", name: "맑은 순두부", nameEn: "Mild Soft Tofu", price: 9000, allergens: ["soy"], coverage: "complete", evidence: "업주 확인" },
      { id: "beef", name: "소고기 순두부", nameEn: "Beef Soft Tofu", price: 11000, allergens: ["soy", "beef", "egg"], coverage: "complete", evidence: "업주 확인" },
      { id: "mushroom", name: "버섯 순두부", nameEn: "Mushroom Soft Tofu", price: 10000, allergens: ["soy", "egg"], coverage: "complete", evidence: "업주 확인" },
      { id: "kimchi", name: "김치 순두부", nameEn: "Kimchi Soft Tofu", price: 10000, allergens: ["soy", "egg"], coverage: "complete", evidence: "업주 확인" },
      { id: "ham", name: "햄치즈 순두부", nameEn: "Ham Cheese Soft Tofu", price: 11500, allergens: ["soy", "egg", "milk", "pork"], coverage: "complete", evidence: "업주 확인" },
      { id: "vegetable", name: "야채 순두부", nameEn: "Vegetable Soft Tofu", price: 9500, allergens: ["soy", "egg"], coverage: "complete", evidence: "업주 확인" },
      { id: "shrimp", name: "새우 순두부", nameEn: "Shrimp Soft Tofu", price: 11500, allergens: ["soy", "egg", "shrimp"], coverage: "complete", evidence: "업주 확인" },
      { id: "seafood", name: "해물 순두부", nameEn: "Seafood Soft Tofu", price: 12000, allergens: ["soy", "egg", "shrimp", "squid", "shellfish"], coverage: "complete", evidence: "업주 확인" },
    ],
  },
  {
    kakaoPlaceId: "demo-donkatsu", storeName: "정직한 돈까스", source: "매장 알레르겐 표", verifiedAt: "2026-08-18T02:40:00.000Z", evidenceLevel: "restaurant-verified",
    menus: [
      { id: "loin", name: "등심 돈까스", nameEn: "Pork Loin Cutlet", price: 12000, allergens: ["pork", "wheat", "egg"], coverage: "complete", evidence: "매장 알레르겐 표" },
      { id: "tenderloin", name: "안심 돈까스", nameEn: "Pork Tenderloin Cutlet", price: 13000, allergens: ["pork", "wheat", "egg"], coverage: "complete", evidence: "매장 알레르겐 표" },
      { id: "cheese", name: "치즈 돈까스", nameEn: "Cheese Cutlet", price: 14500, allergens: ["pork", "wheat", "egg", "milk"], coverage: "complete", evidence: "매장 알레르겐 표" },
      { id: "fish", name: "생선까스", nameEn: "Fish Cutlet", price: 12500, allergens: ["wheat", "egg"], coverage: "complete", evidence: "매장 알레르겐 표" },
      { id: "curry", name: "카레 돈까스", nameEn: "Curry Cutlet", price: 13500, allergens: ["pork", "wheat", "egg", "milk"], coverage: "complete", evidence: "매장 알레르겐 표" },
    ],
  },
  {
    kakaoPlaceId: "demo-chinese", storeName: "홍운각", source: "메뉴판 OCR + 업주 일부 확인", verifiedAt: "2026-08-12T09:00:00.000Z", evidenceLevel: "restaurant-verified",
    menus: [
      { id: "jajang", name: "짜장면", nameEn: "Jajangmyeon", price: 8000, allergens: ["wheat", "soy", "pork"], coverage: "complete", evidence: "업주 확인" },
      { id: "jjamppong", name: "해물짬뽕", nameEn: "Seafood Jjamppong", price: 10000, allergens: ["wheat", "shrimp", "squid", "shellfish"], coverage: "complete", evidence: "업주 확인" },
      { id: "fried-rice", name: "새우볶음밥", nameEn: "Shrimp Fried Rice", price: 9000, allergens: ["shrimp", "egg", "soy"], coverage: "complete", evidence: "업주 확인" },
      { id: "kkanpung", name: "깐풍새우", nameEn: "Spicy Fried Shrimp", price: 28000, allergens: ["shrimp", "wheat", "egg", "soy"], coverage: "complete", evidence: "업주 확인" },
      { id: "tangsuyuk", name: "탕수육", nameEn: "Sweet and Sour Pork", price: 24000, allergens: ["pork", "wheat", "soy"], coverage: "partial", evidence: "소스 제품 미확인" },
      { id: "mapo", name: "마파두부", nameEn: "Mapo Tofu", price: 18000, allergens: ["soy", "pork"], coverage: "partial", evidence: "소스 제품 미확인" },
    ],
  },
];

export const RESTAURANT_MENU_DB_BY_KAKAO_ID = new Map(RESTAURANT_MENU_DB.map((restaurant) => [restaurant.kakaoPlaceId, restaurant]));
