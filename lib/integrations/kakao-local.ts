import { fixtureKakaoPlaces } from "@/data/restaurant-menu-db";
import { withTimeout, type DataModeOverride } from "@/lib/integrations/common";
import type { KakaoPlace, KakaoPlaceSourceStatus } from "@/lib/restaurant-types";

export type KakaoDocument = {
  id?: string;
  place_name?: string;
  category_group_code?: string;
  category_name?: string;
  phone?: string;
  address_name?: string;
  road_address_name?: string;
  x?: string;
  y?: string;
  place_url?: string;
  distance?: string;
};

const CAFE_OR_DESSERT_QUERY_TERMS = [
  "카페", "커피", "빙수", "설빙", "디저트", "베이커리", "빵", "제과", "와플", "아이스크림", "초콜릿", "차", "티룸",
];

const DESSERT_RESTAURANT_CATEGORY_TERMS = [
  "간식", "카페", "빙수", "디저트", "제과", "베이커리", "아이스크림", "초콜릿", "도넛", "떡", "한과",
];

const MAX_EXACT_CHAIN_BRANCHES = 3;

type KakaoKeywordResponse = {
  meta?: { total_count?: number; pageable_count?: number; is_end?: boolean };
  documents?: KakaoDocument[];
};

export interface KakaoPlaceLookup {
  places: KakaoPlace[];
  status: KakaoPlaceSourceStatus;
}

export interface KakaoPlaceSearchOptions {
  radiusMeters?: number;
  size?: number;
}

function normalizeDocument(document: KakaoDocument): KakaoPlace | undefined {
  const longitude = Number(document.x);
  const latitude = Number(document.y);
  if (!document.id || !document.place_name || !Number.isFinite(longitude) || !Number.isFinite(latitude)) return undefined;
  return {
    id: document.id,
    placeName: document.place_name,
    categoryName: document.category_name ?? "음식점",
    phone: document.phone ?? "",
    addressName: document.address_name ?? "",
    roadAddressName: document.road_address_name ?? "",
    longitude,
    latitude,
    placeUrl: document.place_url ?? `https://place.map.kakao.com/${encodeURIComponent(document.id)}`,
    distanceMeters: Math.max(0, Number(document.distance) || 0),
  };
}

function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function hasCafeOrDessertIntent(query: string): boolean {
  const normalized = normalizeSearchText(query);
  return CAFE_OR_DESSERT_QUERY_TERMS.some((term) => normalized.includes(normalizeSearchText(term)));
}

function isFoodCafe(document: KakaoDocument): boolean {
  return document.category_group_code === "CE7" && (document.category_name ?? "").startsWith("음식점 > 카페");
}

function isDessertRestaurant(document: KakaoDocument): boolean {
  const category = document.category_name ?? "";
  return document.category_group_code === "FD6"
    && DESSERT_RESTAURANT_CATEGORY_TERMS.some((term) => category.includes(term));
}

function isExactChainMatch(document: KakaoDocument, normalizedQuery: string): boolean {
  if (!normalizedQuery || !normalizeSearchText(document.place_name ?? "").startsWith(normalizedQuery)) return false;
  const categoryTail = (document.category_name ?? "").split(">").at(-1)?.trim() ?? "";
  return normalizeSearchText(categoryTail) === normalizedQuery;
}

/** 카카오 키워드 후보에서 실제 식음 업종만 남기고, 디저트 검색에는 닭요리·주점 같은 저관련 음식점을 제외한다. */
export function filterKakaoDocumentsForQuery(documents: KakaoDocument[], query: string): KakaoDocument[] {
  const cafeOrDessertIntent = hasCafeOrDessertIntent(query);
  const normalizedQuery = normalizeSearchText(query);
  const foodDocuments = documents.filter((document) => {
    if (cafeOrDessertIntent) return isFoodCafe(document) || isDessertRestaurant(document);
    if (document.category_group_code === "FD6") return true;
    return isFoodCafe(document)
      && Boolean(normalizedQuery)
      && normalizeSearchText(document.place_name ?? "").includes(normalizedQuery);
  });
  const exactChainMatches = foodDocuments.filter((document) => isExactChainMatch(document, normalizedQuery));
  return exactChainMatches.length >= 2
    ? exactChainMatches.slice(0, MAX_EXACT_CHAIN_BRANCHES)
    : foodDocuments;
}

export async function searchKakaoPlaces(
  query: string,
  latitude: number,
  longitude: number,
  mode: DataModeOverride,
  options: KakaoPlaceSearchOptions = {},
): Promise<KakaoPlaceLookup> {
  const checkedAt = new Date().toISOString();
  if (mode === "fixture") {
    const places = fixtureKakaoPlaces(query, latitude, longitude);
    return {
      places,
      status: { configured: true, reachable: true, healthy: true, mode, message: "목데이터 데모 · 카카오 장소 응답 fixture", recordCount: places.length, checkedAt },
    };
  }

  const key = process.env.KAKAO_REST_API_KEY?.trim();
  if (!key) return {
    places: [],
    status: { configured: false, reachable: false, healthy: false, mode, message: "KAKAO_REST_API_KEY가 설정되지 않았습니다.", recordCount: 0, checkedAt },
  };

  try {
    const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
    url.searchParams.set("query", query);
    url.searchParams.set("x", String(longitude));
    url.searchParams.set("y", String(latitude));
    const configuredRadius = Number(process.env.KAKAO_SEARCH_RADIUS?.trim() || "5000");
    const radiusMeters = Number.isFinite(options.radiusMeters)
      ? Math.min(20000, Math.max(0, Math.round(options.radiusMeters ?? configuredRadius)))
      : configuredRadius;
    const size = Number.isFinite(options.size) ? Math.min(15, Math.max(1, Math.round(options.size ?? 15))) : 15;
    url.searchParams.set("radius", String(radiusMeters));
    url.searchParams.set("size", String(size));
    url.searchParams.set("sort", "distance");
    const response = await fetch(url, {
      signal: withTimeout(9000), cache: "no-store", headers: { Authorization: `KakaoAK ${key}`, Accept: "application/json" },
    });
    if (!response.ok) {
      // 카카오는 서비스 비활성·도메인 미등록을 본문 message로만 구분해 알려준다.
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      throw new Error(detail ? `HTTP ${response.status} · ${detail}` : `HTTP ${response.status}`);
    }
    const payload = (await response.json()) as KakaoKeywordResponse;
    const sourceDocuments = payload.documents ?? [];
    const places = filterKakaoDocumentsForQuery(sourceDocuments, query)
      .map(normalizeDocument)
      .filter((place): place is KakaoPlace => Boolean(place));
    return {
      places,
      status: {
        configured: true,
        reachable: true,
        healthy: true,
        mode,
        message: `카카오 키워드 장소 검색 정상 · 수신 ${sourceDocuments.length}개 중 식음 후보 ${places.length}개`,
        recordCount: places.length,
        checkedAt,
      },
    };
  } catch (error) {
    return {
      places: [],
      status: { configured: true, reachable: false, healthy: false, mode, message: `카카오 실호출 실패: ${error instanceof Error ? error.message : "unknown"}`, recordCount: 0, checkedAt },
    };
  }
}
