import type { PoolClient } from "pg";
import { createSeedState } from "@/data/seed";
import { withDatabaseTransaction } from "@/lib/db/pool";
import {
  dishKnowledgeFromRow,
  menuFromRow,
  placeReportFromRow,
  questionFromRow,
  scanObservationFromRow,
  upsertDishKnowledge,
  upsertMenu,
  type DishKnowledgeRow,
  type MenuRow,
  type PlaceReportRow,
  type QuestionRow,
  type ScanObservationRow,
} from "@/lib/db/runtime/shared";
import type { RuntimeState } from "@/lib/types";

async function loadRuntimeState(client: PoolClient): Promise<RuntimeState> {
  const menus = await client.query<MenuRow>("SELECT * FROM menus ORDER BY id");
  const questions = await client.query<QuestionRow>("SELECT * FROM questions ORDER BY created_at DESC");
  const reports = await client.query<PlaceReportRow>(
    "SELECT * FROM place_reports WHERE expires_at > now() ORDER BY reported_at DESC",
  );
  const knowledge = await client.query<DishKnowledgeRow>("SELECT * FROM dish_knowledge ORDER BY normalized_name");
  const observations = await client.query<ScanObservationRow>("SELECT * FROM scan_observations ORDER BY observed_at");
  return {
    menus: menus.rows.map(menuFromRow),
    questions: questions.rows.map(questionFromRow),
    placeReports: reports.rows.map(placeReportFromRow),
    dishKnowledge: knowledge.rows.map(dishKnowledgeFromRow),
    scanObservations: observations.rows.map(scanObservationFromRow),
  };
}

export async function resetDemoInDatabase(): Promise<RuntimeState> {
  return withDatabaseTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [761348212]);
    await client.query("DELETE FROM questions");
    await client.query("DELETE FROM menus");
    await client.query("DELETE FROM place_reports WHERE source_mode = 'fixture'");
    await client.query("DELETE FROM dish_knowledge WHERE source = 'curated'");
    const seed = createSeedState();
    for (const menu of seed.menus) await upsertMenu(client, menu);
    for (const record of seed.dishKnowledge) await upsertDishKnowledge(client, record);
    return loadRuntimeState(client);
  });
}
