import { fixtureKakaoPlaces } from "@/data/restaurant-menu-db";
import { withTimeout, type DataModeOverride } from "@/lib/integrations/common";
import type { KakaoPlace, KakaoPlaceSourceStatus } from "@/lib/restaurant-types";

type KakaoDocument = {
  id?: string;
  place_name?: string;
  category_name?: string;
  phone?: string;
  address_name?: string;
  road_address_name?: string;
  x?: string;
  y?: string;
  place_url?: string;
  distance?: string;
};

type KakaoKeywordResponse = {
  meta?: { total_count?: number; pageable_count?: number; is_end?: boolean };
  documents?: KakaoDocument[];
};

export interface KakaoPlaceLookup {
  places: KakaoPlace[];
  status: KakaoPlaceSourceStatus;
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

export async function searchKakaoPlaces(query: string, latitude: number, longitude: number, mode: DataModeOverride): Promise<KakaoPlaceLookup> {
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
    url.searchParams.set("category_group_code", "FD6");
    url.searchParams.set("x", String(longitude));
    url.searchParams.set("y", String(latitude));
    url.searchParams.set("radius", process.env.KAKAO_SEARCH_RADIUS?.trim() || "5000");
    url.searchParams.set("size", "15");
    url.searchParams.set("sort", "distance");
    const response = await fetch(url, {
      signal: withTimeout(9000), cache: "no-store", headers: { Authorization: `KakaoAK ${key}`, Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as KakaoKeywordResponse;
    const places = (payload.documents ?? []).map(normalizeDocument).filter((place): place is KakaoPlace => Boolean(place));
    return {
      places,
      status: { configured: true, reachable: true, healthy: true, mode, message: `카카오 키워드 장소 검색 정상 · 노출 가능 ${payload.meta?.pageable_count ?? places.length}개`, recordCount: places.length, checkedAt },
    };
  } catch (error) {
    return {
      places: [],
      status: { configured: true, reachable: false, healthy: false, mode, message: `카카오 실호출 실패: ${error instanceof Error ? error.message : "unknown"}`, recordCount: 0, checkedAt },
    };
  }
}
