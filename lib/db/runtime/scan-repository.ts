import { randomUUID } from "node:crypto";
import { mergeDishKnowledge } from "@/lib/dish-knowledge";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db/pool";
import {
  dishKnowledgeFromRow,
  ensureRuntimeSeedWithClient,
  scanObservationFromRow,
  upsertDishKnowledge,
  upsertMenu,
  type DishKnowledgeRow,
  type ScanObservationRow,
} from "@/lib/db/runtime/shared";
import type { DishKnowledgeRecord, MenuItem, ScanObservation, ScanPlaceReference, ScanRestaurantHints } from "@/lib/types";

export async function saveLiveScanToDatabase(
  menus: MenuItem[],
  incomingKnowledge: DishKnowledgeRecord[],
  restaurantHints?: ScanRestaurantHints,
): Promise<ScanObservation> {
  return withDatabaseTransaction(async (client) => {
    await ensureRuntimeSeedWithClient(client);
    const observedAt = menus[0]?.provenance?.dataAsOf ?? new Date().toISOString();
    const normalizedNames = incomingKnowledge.map((record) => record.normalizedName);
    const existing = normalizedNames.length
      ? await client.query<DishKnowledgeRow>(
        "SELECT * FROM dish_knowledge WHERE normalized_name = ANY($1::text[]) FOR UPDATE",
        [normalizedNames],
      )
      : { rows: [] as DishKnowledgeRow[] };
    const byName = new Map(existing.rows.map((row) => [row.normalized_name, dishKnowledgeFromRow(row)]));
    for (const incoming of incomingKnowledge) {
      const current = byName.get(incoming.normalizedName);
      const next = current
        ? mergeDishKnowledge(current, incoming, observedAt)
        : { ...incoming, firstSeenAt: observedAt, lastSeenAt: observedAt, observationCount: 1 };
      await upsertDishKnowledge(client, next);
    }

    const observationId = randomUUID();
    const observedMenus = menus.map((menu) => ({ ...menu, storeId: `scan:${observationId}` }));
    await client.query("DELETE FROM menus WHERE id LIKE 'scan-%' AND store_id LIKE 'scan:%'");
    for (const menu of observedMenus) await upsertMenu(client, menu);
    const observation: ScanObservation = {
      id: observationId,
      observedAt,
      menus: structuredClone(observedMenus),
      ...(restaurantHints ? { restaurantHints: structuredClone(restaurantHints) } : {}),
      placeLinkStatus: "unlinked",
    };
    await client.query(
      "INSERT INTO scan_observations(id, observed_at, menus, restaurant_hints, place_link_status) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5)",
      [observation.id, observation.observedAt, JSON.stringify(observation.menus), restaurantHints ? JSON.stringify(restaurantHints) : null, observation.placeLinkStatus],
    );
    return observation;
  });
}

export async function getScanObservationFromDatabase(observationId: string): Promise<ScanObservation | undefined> {
  const result = await queryDatabase<ScanObservationRow>("SELECT * FROM scan_observations WHERE id = $1", [observationId]);
  return result.rows[0] ? scanObservationFromRow(result.rows[0]) : undefined;
}

export async function recordScanPlaceCandidateInDatabase(
  observationId: string,
  candidate: ScanPlaceReference,
): Promise<ScanObservation> {
  return withDatabaseTransaction(async (client) => {
    const found = await client.query<ScanObservationRow>("SELECT * FROM scan_observations WHERE id = $1 FOR UPDATE", [observationId]);
    const row = found.rows[0];
    if (!row) throw new Error("SCAN_OBSERVATION_NOT_FOUND");
    if (row.place_link_status === "unlinked") {
      const updated = await client.query<ScanObservationRow>(`
        UPDATE scan_observations SET place_link_status = 'candidate', place_candidate = $2::jsonb
        WHERE id = $1 RETURNING *
      `, [observationId, JSON.stringify(candidate)]);
      return scanObservationFromRow(updated.rows[0]);
    }
    return scanObservationFromRow(row);
  });
}

export async function resolveScanPlaceCandidateInDatabase(
  observationId: string,
  action: "confirm" | "dismiss",
): Promise<ScanObservation> {
  return withDatabaseTransaction(async (client) => {
    const found = await client.query<ScanObservationRow>("SELECT * FROM scan_observations WHERE id = $1 FOR UPDATE", [observationId]);
    const row = found.rows[0];
    if (!row) throw new Error("SCAN_OBSERVATION_NOT_FOUND");
    if (row.place_link_status !== "candidate" || !row.place_candidate) throw new Error("SCAN_PLACE_ALREADY_RESOLVED");
    if (action === "confirm") {
      const linkedStoreId = `kakao:${row.place_candidate.id}`;
      const linkedMenus = row.menus.map((menu) => ({ ...menu, storeId: linkedStoreId }));
      await client.query(
        "UPDATE menus SET store_id = $2, updated_at = now() WHERE id = ANY($1::text[])",
        [linkedMenus.map((menu) => menu.id), linkedStoreId],
      );
      const updated = await client.query<ScanObservationRow>(`
        UPDATE scan_observations SET
          place_link_status = 'confirmed',
          confirmed_place = place_candidate,
          place_candidate = NULL,
          menus = $2::jsonb
        WHERE id = $1 RETURNING *
      `, [observationId, JSON.stringify(linkedMenus)]);
      return scanObservationFromRow(updated.rows[0]);
    }
    const updated = await client.query<ScanObservationRow>(`
      UPDATE scan_observations SET
        place_link_status = 'dismissed',
        confirmed_place = NULL,
        place_candidate = NULL
      WHERE id = $1 RETURNING *
    `, [observationId]);
    return scanObservationFromRow(updated.rows[0]);
  });
}
