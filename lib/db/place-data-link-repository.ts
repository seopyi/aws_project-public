import { queryDatabase } from "@/lib/db/pool";
import type {
  KakaoPlace,
  PlaceDataLink,
  PlaceDataLinkStatus,
  PlaceDataMatchMethod,
  PlaceDataTargetType,
} from "@/lib/restaurant-types";

interface PlaceDataLinkRow {
  kakao_place_id: string;
  target_type: PlaceDataTargetType;
  target_id: string;
  link_status: PlaceDataLinkStatus;
  match_method: PlaceDataMatchMethod;
  match_signals: unknown;
  source_data_version: string | null;
  confirmed_at: Date | string;
}

export interface ExactPlaceDataLinkInput {
  place: KakaoPlace;
  targetType: PlaceDataTargetType;
  targetId: string;
  linkStatus?: PlaceDataLinkStatus;
  matchMethod: PlaceDataMatchMethod;
  matchSignals: string[];
  sourceDataVersion?: string;
}

export class PlaceDataLinkConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlaceDataLinkConflictError";
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function placeDataLink(row: PlaceDataLinkRow): PlaceDataLink {
  return {
    kakaoPlaceId: row.kakao_place_id,
    targetType: row.target_type,
    targetId: row.target_id,
    linkStatus: row.link_status,
    matchMethod: row.match_method,
    matchSignals: stringArray(row.match_signals),
    ...(row.source_data_version ? { sourceDataVersion: row.source_data_version } : {}),
    confirmedAt: new Date(row.confirmed_at).toISOString(),
  };
}

export async function findPlaceDataLinks(
  kakaoPlaceIds: string[],
  targetType: PlaceDataTargetType,
): Promise<Map<string, PlaceDataLink>> {
  if (!kakaoPlaceIds.length) return new Map();
  const result = await queryDatabase<PlaceDataLinkRow>(`
    SELECT kakao_place_id, target_type, target_id, link_status, match_method,
      match_signals, source_data_version, confirmed_at
    FROM place_data_links
    WHERE kakao_place_id = ANY($1::text[])
      AND target_type = $2
  `, [kakaoPlaceIds, targetType]);
  return new Map(result.rows.map((row) => [row.kakao_place_id, placeDataLink(row)]));
}

/**
 * 같은 카카오 장소·대상 유형의 확정 대상은 조용히 교체하지 않는다.
 * 동일 링크의 재관측만 스냅샷과 last_seen_at을 갱신한다.
 */
export async function upsertExactPlaceDataLink(input: ExactPlaceDataLinkInput): Promise<PlaceDataLink> {
  try {
    const result = await queryDatabase<PlaceDataLinkRow>(`
      INSERT INTO place_data_links (
        kakao_place_id, target_type, target_id, link_status, match_method, match_signals,
        kakao_place_name, kakao_category_name, kakao_address_name, kakao_road_address_name,
        kakao_phone, kakao_longitude, kakao_latitude, source_data_version
      ) VALUES (
        $1, $2, $3, $4, $5, $6::jsonb,
        $7, $8, $9, $10, $11, $12, $13, $14
      )
      ON CONFLICT (kakao_place_id, target_type) DO UPDATE SET
        kakao_place_name = EXCLUDED.kakao_place_name,
        kakao_category_name = EXCLUDED.kakao_category_name,
        kakao_address_name = EXCLUDED.kakao_address_name,
        kakao_road_address_name = EXCLUDED.kakao_road_address_name,
        kakao_phone = EXCLUDED.kakao_phone,
        kakao_longitude = EXCLUDED.kakao_longitude,
        kakao_latitude = EXCLUDED.kakao_latitude,
        source_data_version = COALESCE(EXCLUDED.source_data_version, place_data_links.source_data_version),
        last_seen_at = now()
      WHERE place_data_links.target_id = EXCLUDED.target_id
      RETURNING kakao_place_id, target_type, target_id, link_status, match_method,
        match_signals, source_data_version, confirmed_at
    `, [
      input.place.id,
      input.targetType,
      input.targetId,
      input.linkStatus ?? "auto-exact",
      input.matchMethod,
      JSON.stringify(input.matchSignals),
      input.place.placeName,
      input.place.categoryName,
      input.place.addressName,
      input.place.roadAddressName,
      input.place.phone,
      input.place.longitude,
      input.place.latitude,
      input.sourceDataVersion ?? null,
    ]);
    if (!result.rows[0]) {
      throw new PlaceDataLinkConflictError(`카카오 장소 ${input.place.id}에 다른 ${input.targetType} 링크가 이미 있습니다.`);
    }
    return placeDataLink(result.rows[0]);
  } catch (error) {
    if (error instanceof PlaceDataLinkConflictError) throw error;
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "23505") {
      throw new PlaceDataLinkConflictError(`대상 ${input.targetType}:${input.targetId}에 충돌하는 카카오 장소 링크가 이미 있습니다.`);
    }
    throw error;
  }
}
