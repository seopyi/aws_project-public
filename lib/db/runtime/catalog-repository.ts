import { randomUUID } from "node:crypto";
import { normalizeDishName } from "@/lib/dish-knowledge";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db/pool";
import { diffMenuSourceItems, menuSourceSnapshot, type MenuSourceItemSnapshot } from "@/lib/menu-source-versioning";
import {
  dishKnowledgeFromRow,
  ensureRuntimeSeed,
  ensureRuntimeSeedWithClient,
  menuFromRow,
  upsertDishKnowledge,
  upsertMenu,
  type DishKnowledgeRow,
  type MenuRow,
  type MenuSourceItemRow,
} from "@/lib/db/runtime/shared";
import type { DishKnowledgeRecord, MenuItem } from "@/lib/types";

export interface MenuSourceSyncSummary {
  runId: string;
  sourceVersion: string;
  sourceDigest: string;
  reused: boolean;
  counts: { new: number; changed: number; unchanged: number; retired: number };
}

export async function getMenusFromDatabase(storeId: string): Promise<MenuItem[]> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<MenuRow>("SELECT * FROM menus WHERE store_id = $1 ORDER BY id", [storeId]);
  return result.rows.map(menuFromRow);
}

export async function syncFranchiseMenusInDatabase(menus: MenuItem[], sourceVersion: string): Promise<MenuSourceSyncSummary> {
  return withDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [761348215]);
    const sourceKey = "franchise-allergen-catalog";
    const previousResult = await client.query<MenuSourceItemRow>(`
      SELECT item_key, current_digest, current_payload, retired_at IS NOT NULL AS retired
      FROM menu_source_items
      WHERE source_key = $1
      ORDER BY item_key
    `, [sourceKey]);
    const previous: MenuSourceItemSnapshot[] = previousResult.rows.map((row) => ({
      itemKey: row.item_key,
      digest: row.current_digest,
      payload: row.current_payload,
      retired: row.retired,
    }));
    const diff = diffMenuSourceItems(previous, menus.map(menuSourceSnapshot));
    const runId = randomUUID();
    const inserted = await client.query<{ id: string }>(`
      INSERT INTO menu_source_sync_runs(
        id, source_key, source_version, source_digest, status,
        new_count, changed_count, unchanged_count, retired_count
      ) VALUES ($1,$2,$3,$4,'completed',$5,$6,$7,$8)
      ON CONFLICT (source_key, source_version, source_digest) DO NOTHING
      RETURNING id
    `, [
      runId, sourceKey, sourceVersion, diff.sourceDigest,
      diff.counts.new, diff.counts.changed, diff.counts.unchanged, diff.counts.retired,
    ]);

    if (!inserted.rowCount) {
      const existing = await client.query<{
        id: string;
        new_count: number;
        changed_count: number;
        unchanged_count: number;
        retired_count: number;
      }>(`
        SELECT id, new_count, changed_count, unchanged_count, retired_count
        FROM menu_source_sync_runs
        WHERE source_key = $1 AND source_version = $2 AND source_digest = $3
      `, [sourceKey, sourceVersion, diff.sourceDigest]);
      for (const menu of menus) await upsertMenu(client, menu);
      const row = existing.rows[0];
      return {
        runId: row.id,
        sourceVersion,
        sourceDigest: diff.sourceDigest,
        reused: true,
        counts: { new: row.new_count, changed: row.changed_count, unchanged: row.unchanged_count, retired: row.retired_count },
      };
    }

    for (const change of diff.changes) {
      if (change.current) {
        await client.query(`
          INSERT INTO menu_source_items(
            source_key, item_key, current_digest, current_payload, first_seen_at,
            last_seen_at, retired_at, last_run_id
          ) VALUES ($1,$2,$3,$4::jsonb,now(),now(),NULL,$5)
          ON CONFLICT (source_key, item_key) DO UPDATE SET
            current_digest = EXCLUDED.current_digest,
            current_payload = EXCLUDED.current_payload,
            last_seen_at = now(),
            retired_at = NULL,
            last_run_id = EXCLUDED.last_run_id
        `, [sourceKey, change.itemKey, change.current.digest, JSON.stringify(change.current.payload), runId]);
      } else {
        await client.query(`
          UPDATE menu_source_items
          SET retired_at = now(), last_run_id = $3
          WHERE source_key = $1 AND item_key = $2
        `, [sourceKey, change.itemKey, runId]);
      }
      await client.query(`
        INSERT INTO menu_source_item_changes(
          run_id, source_key, item_key, change_type, previous_digest, current_digest
        ) VALUES ($1,$2,$3,$4,$5,$6)
      `, [runId, sourceKey, change.itemKey, change.type, change.previousDigest ?? null, change.currentDigest ?? null]);
    }
    for (const menu of menus) await upsertMenu(client, menu);
    return {
      runId,
      sourceVersion,
      sourceDigest: diff.sourceDigest,
      reused: false,
      counts: diff.counts,
    };
  });
}

export async function getMenuFromDatabase(menuId: string): Promise<MenuItem | undefined> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<MenuRow>("SELECT * FROM menus WHERE id = $1", [menuId]);
  return result.rows[0] ? menuFromRow(result.rows[0]) : undefined;
}

export async function saveScannedMenusToDatabase(menus: MenuItem[]): Promise<void> {
  await withDatabaseTransaction(async (client) => {
    await ensureRuntimeSeedWithClient(client);
    await client.query("DELETE FROM menus WHERE id LIKE 'scan-%' AND store_id LIKE 'scan:%'");
    for (const menu of menus) await upsertMenu(client, menu);
  });
}

export async function getDishKnowledgeFromDatabase(names: string[]): Promise<DishKnowledgeRecord[]> {
  await ensureRuntimeSeed();
  const normalized = [...new Set(names.map(normalizeDishName).filter(Boolean))];
  if (!normalized.length) return [];
  const result = await queryDatabase<DishKnowledgeRow>(
    "SELECT * FROM dish_knowledge WHERE normalized_name = ANY($1::text[]) OR normalized_aliases ?| $1::text[] ORDER BY normalized_name",
    [normalized],
  );
  return result.rows.map(dishKnowledgeFromRow);
}

export async function syncDishKnowledgeCatalogInDatabase(records: DishKnowledgeRecord[]): Promise<number> {
  return withDatabaseTransaction(async (client) => {
    await ensureRuntimeSeedWithClient(client);
    for (const record of records) await upsertDishKnowledge(client, record);
    return records.length;
  });
}
