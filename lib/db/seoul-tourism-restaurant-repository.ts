import { queryDatabase } from "@/lib/db/pool";
import { findPlaceDataLinks, PlaceDataLinkConflictError, upsertExactPlaceDataLink } from "@/lib/db/place-data-link-repository";
import { normalizeReferenceName } from "@/lib/allergen-reference";
import { districtFromKakaoPlace } from "@/lib/place-data-link";
import { rankSeoulTourismRestaurantCandidates, type SeoulTourismRestaurantIdentity } from "@/lib/seoul-tourism-restaurant-match";
import type { KakaoPlace, SeoulTourismMenuPreview, SeoulTourismPlaceMatch } from "@/lib/restaurant-types";

interface CandidateRow {
  place_id: string;
  source_restaurant_id: string;
  source_version: string;
  name_ko: string;
  name_en: string | null;
  name_ja: string | null;
  name_zh_cn: string | null;
  name_zh_tw: string | null;
  region_ko: string | null;
  branch_ko: string | null;
  menu_count: number;
  base_district_peer_count?: number;
  full_name_district_peer_count?: number;
}

interface MenuPreviewRow {
  source_restaurant_id: string;
  source_menu_id: string;
  name_ko: string;
  name_en: string | null;
  name_ja: string | null;
  name_zh_cn: string | null;
  name_zh_tw: string | null;
  description_ko: string | null;
  description_en: string | null;
  description_ja: string | null;
  description_zh_cn: string | null;
  description_zh_tw: string | null;
}

function menuPreview(row: MenuPreviewRow): SeoulTourismMenuPreview {
  return {
    sourceMenuId: row.source_menu_id,
    nameKo: row.name_ko,
    nameEn: row.name_en ?? undefined,
    nameJa: row.name_ja ?? undefined,
    nameZhCn: row.name_zh_cn ?? undefined,
    nameZhTw: row.name_zh_tw ?? undefined,
    descriptionKo: row.description_ko ?? undefined,
    descriptionEn: row.description_en ?? undefined,
    descriptionJa: row.description_ja ?? undefined,
    descriptionZhCn: row.description_zh_cn ?? undefined,
    descriptionZhTw: row.description_zh_tw ?? undefined,
  };
}

export async function matchKakaoPlacesToSeoulTourismRestaurants(
  places: KakaoPlace[],
  options: { persistExact?: boolean } = {},
): Promise<Map<string, SeoulTourismPlaceMatch>> {
  if (!places.length) return new Map();
  const existingLinks = await findPlaceDataLinks(places.map((place) => place.id), "seoul-tourism-restaurant");
  const unlinkedPlaces = places.filter((place) => !existingLinks.has(place.id));
  const requested = unlinkedPlaces.map((place) => ({
    place_id: place.id,
    normalized_name: normalizeReferenceName(place.placeName),
    district: districtFromKakaoPlace(place),
  }));
  const candidateResult = await queryDatabase<CandidateRow>(`
    WITH requested AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS input(place_id text, normalized_name text, district text)
    )
    SELECT requested.place_id, restaurant.source_restaurant_id, restaurant.source_version,
      restaurant.name_ko, restaurant.name_en, restaurant.name_ja,
      restaurant.name_zh_cn, restaurant.name_zh_tw,
      restaurant.region_ko, restaurant.branch_ko,
      restaurant.base_district_peer_count, restaurant.full_name_district_peer_count,
      (SELECT count(*)::int FROM seoul_tourism_menus menu
        WHERE menu.source_restaurant_id = restaurant.source_restaurant_id) AS menu_count
    FROM requested
    JOIN LATERAL (
      SELECT candidate_match.*
      FROM (
        SELECT candidate.*, import.source_version,
          (SELECT count(*)::int
            FROM seoul_tourism_restaurants peer
            WHERE peer.search_name_ko = candidate.search_name_ko
              AND coalesce(peer.region_ko, '') = coalesce(candidate.region_ko, '')) AS base_district_peer_count,
          (SELECT count(*)::int
            FROM seoul_tourism_restaurants peer
            WHERE coalesce(peer.region_ko, '') = coalesce(candidate.region_ko, '')
              AND peer.search_name_ko = candidate.search_name_ko
              AND peer.search_name_ko
                || translate(lower(coalesce(peer.branch_ko, '')), E' \\t\\n\\r()[]{}·,._-/', '')
                = candidate.search_name_ko
                  || translate(lower(coalesce(candidate.branch_ko, '')), E' \\t\\n\\r()[]{}·,._-/', '')) AS full_name_district_peer_count
        FROM seoul_tourism_restaurants candidate
        JOIN seoul_tourism_dataset_imports import ON import.id = candidate.source_import_id
        WHERE candidate.region_ko = requested.district
          AND (
            candidate.search_name_ko = requested.normalized_name
            OR (
              candidate.branch_ko IS NOT NULL
              AND requested.normalized_name = candidate.search_name_ko
                || translate(lower(candidate.branch_ko), E' \\t\\n\\r()[]{}·,._-/', '')
            )
            OR (
              candidate.branch_ko IS NOT NULL
              AND requested.normalized_name LIKE candidate.search_name_ko || '%'
            )
            OR (length(candidate.search_name_ko) >= 3 AND requested.normalized_name LIKE candidate.search_name_ko || '%')
            OR (length(requested.normalized_name) >= 3 AND candidate.search_name_ko LIKE requested.normalized_name || '%')
          )
      ) candidate_match
      WHERE (candidate_match.branch_ko IS NOT NULL AND candidate_match.full_name_district_peer_count = 1)
        OR (candidate_match.branch_ko IS NULL AND candidate_match.base_district_peer_count = 1)
      ORDER BY
        CASE
          WHEN requested.normalized_name = candidate_match.search_name_ko
            || translate(lower(coalesce(candidate_match.branch_ko, '')), E' \\t\\n\\r()[]{}·,._-/', '') THEN 0
          WHEN candidate_match.search_name_ko = requested.normalized_name THEN 1
          ELSE 2
        END,
        abs(length(candidate_match.search_name_ko) - length(requested.normalized_name)),
        candidate_match.source_restaurant_id
      LIMIT 12
    ) restaurant ON true
  `, [JSON.stringify(requested)]);

  const linkedTargetIds = [...new Set([...existingLinks.values()].map((link) => link.targetId))];
  const linkedRows: Array<Omit<CandidateRow, "place_id">> = linkedTargetIds.length
    ? (await queryDatabase<Omit<CandidateRow, "place_id">>(`
      SELECT restaurant.source_restaurant_id, import.source_version,
        restaurant.name_ko, restaurant.name_en, restaurant.name_ja,
        restaurant.name_zh_cn, restaurant.name_zh_tw,
        restaurant.region_ko, restaurant.branch_ko,
        (SELECT count(*)::int FROM seoul_tourism_menus menu
          WHERE menu.source_restaurant_id = restaurant.source_restaurant_id) AS menu_count
      FROM seoul_tourism_restaurants restaurant
      JOIN seoul_tourism_dataset_imports import ON import.id = restaurant.source_import_id
      WHERE restaurant.source_restaurant_id = ANY($1::text[])
    `, [linkedTargetIds])).rows
    : [];
  const linkedIdentityByTarget = new Map(linkedRows.map((row) => [row.source_restaurant_id, row]));
  for (const [placeId, link] of existingLinks) {
    const row = linkedIdentityByTarget.get(link.targetId);
    if (row) candidateResult.rows.push({ ...row, place_id: placeId });
  }

  const byPlace = new Map<string, SeoulTourismRestaurantIdentity[]>();
  for (const row of candidateResult.rows) {
    const values = byPlace.get(row.place_id) ?? [];
    values.push({
      sourceRestaurantId: row.source_restaurant_id,
      sourceDataVersion: row.source_version,
      nameKo: row.name_ko,
      nameEn: row.name_en ?? undefined,
      nameJa: row.name_ja ?? undefined,
      nameZhCn: row.name_zh_cn ?? undefined,
      nameZhTw: row.name_zh_tw ?? undefined,
      regionKo: row.region_ko ?? undefined,
      branchKo: row.branch_ko ?? undefined,
      menuCount: row.menu_count,
      baseDistrictPeerCount: row.base_district_peer_count,
      fullNameDistrictPeerCount: row.full_name_district_peer_count,
    });
    byPlace.set(row.place_id, values);
  }

  const rankedByPlace = new Map<string, NonNullable<ReturnType<typeof rankSeoulTourismRestaurantCandidates>>>();
  const placeLinks = new Map(existingLinks);
  const candidateIds = new Set<string>();
  for (const place of places) {
    const identities = byPlace.get(place.id) ?? [];
    const existingLink = existingLinks.get(place.id);
    let ranked = rankSeoulTourismRestaurantCandidates(place, identities);
    if (existingLink && identities[0]) {
      const scored = ranked?.candidates.find((candidate) => candidate.sourceRestaurantId === existingLink.targetId) ?? {
        ...identities[0],
        score: 100,
        signals: ["persisted-place-link"],
      };
      ranked = { status: "exact", candidates: [scored] };
    }
    if (!ranked) continue;
    if (ranked.status === "exact" && !existingLink && options.persistExact !== false) {
      const candidate = ranked.candidates[0];
      try {
        const link = await upsertExactPlaceDataLink({
          place,
          targetType: "seoul-tourism-restaurant",
          targetId: candidate.sourceRestaurantId,
          matchMethod: candidate.branchKo ? "name-branch-district-exact" : "name-district-unique",
          matchSignals: candidate.signals,
          sourceDataVersion: candidate.sourceDataVersion,
        });
        placeLinks.set(place.id, link);
      } catch (error) {
        if (!(error instanceof PlaceDataLinkConflictError)) throw error;
        ranked = { ...ranked, status: "ambiguous" };
      }
    }
    rankedByPlace.set(place.id, ranked);
    ranked.candidates.forEach((candidate) => candidateIds.add(candidate.sourceRestaurantId));
  }
  if (!candidateIds.size) return new Map();

  const previews = await queryDatabase<MenuPreviewRow>(`
    SELECT source_restaurant_id, source_menu_id,
      name_ko, name_en, name_ja, name_zh_cn, name_zh_tw,
      description_ko, description_en, description_ja, description_zh_cn, description_zh_tw
    FROM (
      SELECT menu.*, row_number() OVER (
        PARTITION BY source_restaurant_id ORDER BY source_row_number
      ) AS preview_rank
      FROM seoul_tourism_menus menu
      WHERE source_restaurant_id = ANY($1::text[])
    ) ranked
    WHERE preview_rank <= 8
    ORDER BY source_restaurant_id, preview_rank
  `, [[...candidateIds]]);
  const menusByRestaurant = new Map<string, SeoulTourismMenuPreview[]>();
  for (const row of previews.rows) {
    const menus = menusByRestaurant.get(row.source_restaurant_id) ?? [];
    menus.push(menuPreview(row));
    menusByRestaurant.set(row.source_restaurant_id, menus);
  }

  const matches = new Map<string, SeoulTourismPlaceMatch>();
  for (const place of places) {
    const ranked = rankedByPlace.get(place.id);
    if (!ranked) continue;
    matches.set(place.id, {
      status: ranked.status,
      candidates: ranked.candidates.map((candidate) => ({
        ...candidate,
        menus: menusByRestaurant.get(candidate.sourceRestaurantId) ?? [],
      })),
      ...(placeLinks.get(place.id) ? { placeLink: placeLinks.get(place.id) } : {}),
    });
  }
  return matches;
}
