import { createHash, randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import { createSeedState } from "@/data/seed";
import { mergeDishKnowledge, normalizeDishName } from "@/lib/dish-knowledge";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db/pool";
import { createPlaceReport, summarizePlaceReports } from "@/lib/place-reports";
import { diffMenuSourceItems, menuSourceSnapshot, type MenuSourceItemSnapshot } from "@/lib/menu-source-versioning";
import type {
  DishKnowledgeRecord,
  MenuItem,
  PlaceQuestionReport,
  PlaceQuestionReportDraft,
  PlaceQuestionReportSummary,
  Question,
  RuntimeState,
  ScanObservation,
  ScanPlaceReference,
  ScanRestaurantHints,
} from "@/lib/types";

type PublicPlaceReport = Omit<PlaceQuestionReport, "reporterHash">;

interface MenuRow extends QueryResultRow {
  id: string;
  store_id: string;
  name: string;
  name_en: string;
  price: number;
  category: string;
  description: string;
  emoji: string;
  spice_level: number;
  ingredients: MenuItem["ingredients"];
  cross_contact: string[];
  culture_guide: MenuItem["cultureGuide"] | null;
  dish_knowledge: MenuItem["dishKnowledge"] | null;
  provenance: MenuItem["provenance"] | null;
  verification_claim: MenuItem["verificationClaim"] | null;
  verified_by: string | null;
  verified_at: Date | string | null;
}

interface QuestionRow extends QueryResultRow {
  id: string;
  store_id: string;
  menu_id: string;
  text_ko: string;
  text_en: string;
  status: Question["status"];
  answer: boolean | null;
  created_at: Date | string;
  answered_at: Date | string | null;
}

interface PlaceReportRow extends QueryResultRow {
  id: string;
  place_id: string;
  place_name: string;
  question_id: string;
  question_ko: string;
  question_en: string;
  response_mode: PlaceQuestionReport["responseMode"];
  answer: PlaceQuestionReport["answer"];
  answer_note: string | null;
  source_mode: PlaceQuestionReport["sourceMode"];
  reporter_hash: string;
  reported_at: Date | string;
  expires_at: Date | string;
  inserted?: boolean;
}

interface DishKnowledgeRow extends QueryResultRow {
  id: string;
  normalized_name: string;
  normalized_aliases: string[];
  name_ko: string;
  name_en: string;
  category: string;
  description: string;
  typical_spice_level: number;
  typical_ingredients: DishKnowledgeRecord["typicalIngredients"];
  culture_guide: DishKnowledgeRecord["cultureGuide"] | null;
  source: DishKnowledgeRecord["source"];
  localization_status: DishKnowledgeRecord["localizationStatus"];
  first_seen_at: Date | string;
  last_seen_at: Date | string;
  observation_count: number;
}

interface ScanObservationRow extends QueryResultRow {
  id: string;
  observed_at: Date | string;
  menus: MenuItem[];
  restaurant_hints: ScanRestaurantHints | null;
  place_link_status: ScanObservation["placeLinkStatus"];
  place_candidate: ScanPlaceReference | null;
  confirmed_place: ScanPlaceReference | null;
}

interface MenuSourceItemRow extends QueryResultRow {
  item_key: string;
  current_digest: string;
  current_payload: Record<string, unknown>;
  retired: boolean;
}

export interface MenuSourceSyncSummary {
  runId: string;
  sourceVersion: string;
  sourceDigest: string;
  reused: boolean;
  counts: { new: number; changed: number; unchanged: number; retired: number };
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function menuFromRow(row: MenuRow): MenuItem {
  return {
    id: row.id,
    storeId: row.store_id,
    name: row.name,
    nameEn: row.name_en,
    price: row.price,
    category: row.category,
    description: row.description,
    emoji: row.emoji,
    spiceLevel: row.spice_level,
    ingredients: row.ingredients,
    crossContact: row.cross_contact,
    ...(row.culture_guide ? { cultureGuide: row.culture_guide } : {}),
    ...(row.dish_knowledge ? { dishKnowledge: row.dish_knowledge } : {}),
    ...(row.provenance ? { provenance: row.provenance } : {}),
    ...(row.verification_claim ? { verificationClaim: row.verification_claim } : {}),
    ...(row.verified_by ? { verifiedBy: row.verified_by } : {}),
    ...(row.verified_at ? { verifiedAt: iso(row.verified_at) } : {}),
  };
}

function questionFromRow(row: QuestionRow): Question {
  return {
    id: row.id,
    storeId: row.store_id,
    menuId: row.menu_id,
    textKo: row.text_ko,
    textEn: row.text_en,
    status: row.status,
    ...(row.answer !== null ? { answer: row.answer } : {}),
    createdAt: iso(row.created_at),
    ...(row.answered_at ? { answeredAt: iso(row.answered_at) } : {}),
  };
}

function placeReportFromRow(row: PlaceReportRow): PlaceQuestionReport {
  return {
    id: row.id,
    placeId: row.place_id,
    placeName: row.place_name,
    questionId: row.question_id,
    questionKo: row.question_ko,
    questionEn: row.question_en,
    responseMode: row.response_mode,
    answer: row.answer,
    ...(row.answer_note ? { answerNote: row.answer_note } : {}),
    sourceMode: row.source_mode,
    reporterHash: row.reporter_hash,
    reportedAt: iso(row.reported_at),
    expiresAt: iso(row.expires_at),
  };
}

function publicPlaceReport(report: PlaceQuestionReport): PublicPlaceReport {
  const { reporterHash: _reporterHash, ...publicReport } = report;
  return publicReport;
}

function dishKnowledgeFromRow(row: DishKnowledgeRow): DishKnowledgeRecord {
  return {
    id: row.id,
    normalizedName: row.normalized_name,
    normalizedAliases: row.normalized_aliases ?? [],
    nameKo: row.name_ko,
    nameEn: row.name_en,
    category: row.category,
    description: row.description,
    typicalSpiceLevel: row.typical_spice_level,
    typicalIngredients: row.typical_ingredients,
    ...(row.culture_guide ? { cultureGuide: row.culture_guide } : {}),
    source: row.source,
    localizationStatus: row.localization_status,
    firstSeenAt: iso(row.first_seen_at),
    lastSeenAt: iso(row.last_seen_at),
    observationCount: row.observation_count,
  };
}

function scanObservationFromRow(row: ScanObservationRow): ScanObservation {
  return {
    id: row.id,
    observedAt: iso(row.observed_at),
    menus: row.menus,
    ...(row.restaurant_hints ? { restaurantHints: row.restaurant_hints } : {}),
    placeLinkStatus: row.place_link_status,
    ...(row.place_candidate ? { placeCandidate: row.place_candidate } : {}),
    ...(row.confirmed_place ? { confirmedPlace: row.confirmed_place } : {}),
  };
}

async function upsertMenu(client: PoolClient, menu: MenuItem): Promise<void> {
  await client.query(`
    INSERT INTO menus(
      id, store_id, name, name_en, price, category, description, emoji, spice_level,
      ingredients, cross_contact, culture_guide, dish_knowledge, provenance,
      verification_claim, verified_by, verified_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,now())
    ON CONFLICT (id) DO UPDATE SET
      store_id = EXCLUDED.store_id,
      name = EXCLUDED.name,
      name_en = EXCLUDED.name_en,
      price = EXCLUDED.price,
      category = EXCLUDED.category,
      description = EXCLUDED.description,
      emoji = EXCLUDED.emoji,
      spice_level = EXCLUDED.spice_level,
      ingredients = EXCLUDED.ingredients,
      cross_contact = EXCLUDED.cross_contact,
      culture_guide = EXCLUDED.culture_guide,
      dish_knowledge = EXCLUDED.dish_knowledge,
      provenance = EXCLUDED.provenance,
      verification_claim = EXCLUDED.verification_claim,
      verified_by = EXCLUDED.verified_by,
      verified_at = EXCLUDED.verified_at,
      updated_at = now()
  `, [
    menu.id, menu.storeId, menu.name, menu.nameEn, menu.price, menu.category, menu.description, menu.emoji,
    menu.spiceLevel, JSON.stringify(menu.ingredients), JSON.stringify(menu.crossContact),
    menu.cultureGuide ? JSON.stringify(menu.cultureGuide) : null,
    menu.dishKnowledge ? JSON.stringify(menu.dishKnowledge) : null,
    menu.provenance ? JSON.stringify(menu.provenance) : null,
    menu.verificationClaim ? JSON.stringify(menu.verificationClaim) : null,
    menu.verifiedBy ?? null, menu.verifiedAt ?? null,
  ]);
}

async function upsertDishKnowledge(client: PoolClient, record: DishKnowledgeRecord): Promise<void> {
  await client.query(`
    INSERT INTO dish_knowledge(
      id, normalized_name, normalized_aliases, name_ko, name_en, category, description, typical_spice_level,
      typical_ingredients, culture_guide, source, localization_status, first_seen_at,
      last_seen_at, observation_count, updated_at
    ) VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15,now())
    ON CONFLICT (normalized_name) DO UPDATE SET
      id = EXCLUDED.id,
      normalized_aliases = EXCLUDED.normalized_aliases,
      name_ko = EXCLUDED.name_ko,
      name_en = EXCLUDED.name_en,
      category = EXCLUDED.category,
      description = EXCLUDED.description,
      typical_spice_level = EXCLUDED.typical_spice_level,
      typical_ingredients = EXCLUDED.typical_ingredients,
      culture_guide = EXCLUDED.culture_guide,
      source = EXCLUDED.source,
      localization_status = EXCLUDED.localization_status,
      first_seen_at = EXCLUDED.first_seen_at,
      last_seen_at = EXCLUDED.last_seen_at,
      observation_count = EXCLUDED.observation_count,
      updated_at = now()
  `, [
    record.id, record.normalizedName, JSON.stringify(record.normalizedAliases), record.nameKo, record.nameEn, record.category, record.description,
    record.typicalSpiceLevel, JSON.stringify(record.typicalIngredients),
    record.cultureGuide ? JSON.stringify(record.cultureGuide) : null,
    record.source, record.localizationStatus, record.firstSeenAt, record.lastSeenAt, record.observationCount,
  ]);
}

async function ensureRuntimeSeedWithClient(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock($1)", [761348212]);
  const count = await client.query<{ count: number }>("SELECT count(*)::int AS count FROM menus");
  if (count.rows[0].count > 0) return;
  const seed = createSeedState();
  for (const menu of seed.menus) await upsertMenu(client, menu);
  for (const record of seed.dishKnowledge) await upsertDishKnowledge(client, record);
}

async function ensureRuntimeSeed(): Promise<void> {
  await withDatabaseTransaction(ensureRuntimeSeedWithClient);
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
    // 이전 미연결 촬영만 정리하고 사용자가 카카오 장소로 확인한 메뉴 관찰은 보존한다.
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

export async function getQuestionsFromDatabase(storeId: string, status?: Question["status"]): Promise<Question[]> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<QuestionRow>(`
    SELECT * FROM questions
    WHERE store_id = $1 AND ($2::text IS NULL OR status = $2)
    ORDER BY created_at DESC
  `, [storeId, status ?? null]);
  return result.rows.map(questionFromRow);
}

export async function getQuestionFromDatabase(questionId: string): Promise<Question | undefined> {
  const result = await queryDatabase<QuestionRow>("SELECT * FROM questions WHERE id = $1", [questionId]);
  return result.rows[0] ? questionFromRow(result.rows[0]) : undefined;
}

export async function createQuestionInDatabase(menuId: string): Promise<Question> {
  return withDatabaseTransaction(async (client) => {
    await ensureRuntimeSeedWithClient(client);
    const menuResult = await client.query<MenuRow>("SELECT * FROM menus WHERE id = $1", [menuId]);
    const row = menuResult.rows[0];
    if (!row) throw new Error("MENU_NOT_FOUND");
    const menu = menuFromRow(row);
    const id = randomUUID();
    const created = await client.query<QuestionRow>(`
      INSERT INTO questions(id, store_id, menu_id, text_ko, text_en, status)
      VALUES ($1,$2,$3,$4,$5,'pending')
      ON CONFLICT (menu_id) WHERE status = 'pending' DO NOTHING
      RETURNING *
    `, [
      id,
      menu.storeId,
      menuId,
      menu.verificationClaim?.questionKo ?? `${menu.name}에 표시되지 않은 위험 재료나 교차오염 가능성이 없나요?`,
      menu.verificationClaim?.questionEn ?? `Is ${menu.nameEn} free from unlisted risky ingredients and cross-contact?`,
    ]);
    if (created.rows[0]) return questionFromRow(created.rows[0]);
    const existing = await client.query<QuestionRow>(
      "SELECT * FROM questions WHERE menu_id = $1 AND status = 'pending'",
      [menuId],
    );
    return questionFromRow(existing.rows[0]);
  });
}

export async function answerQuestionInDatabase(questionId: string, answer: boolean): Promise<Question> {
  return withDatabaseTransaction(async (client) => {
    const questionResult = await client.query<QuestionRow>("SELECT * FROM questions WHERE id = $1 FOR UPDATE", [questionId]);
    const question = questionResult.rows[0];
    if (!question) throw new Error("QUESTION_NOT_FOUND");
    const menuResult = await client.query<MenuRow>("SELECT * FROM menus WHERE id = $1 FOR UPDATE", [question.menu_id]);
    const menuRow = menuResult.rows[0];
    if (!menuRow) throw new Error("MENU_NOT_FOUND");
    const menu = menuFromRow(menuRow);
    if (answer && menu.verificationClaim) {
      const claim = menu.verificationClaim.ingredientIfYes;
      if (!menu.ingredients.some((ingredient) => ingredient.name === claim.name)) menu.ingredients.push(claim);
    }
    const answeredAt = new Date().toISOString();
    const updatedQuestion = await client.query<QuestionRow>(`
      UPDATE questions SET status = 'answered', answer = $2, answered_at = $3 WHERE id = $1 RETURNING *
    `, [questionId, answer, answeredAt]);
    await client.query(`
      UPDATE menus SET ingredients = $2::jsonb, verified_by = $3, verified_at = $4,
        verification_claim = NULL, updated_at = now()
      WHERE id = $1
    `, [menu.id, JSON.stringify(menu.ingredients), "홍길동 사장님", answeredAt]);
    return questionFromRow(updatedQuestion.rows[0]);
  });
}

export async function verifyMenuInDatabase(menuId: string): Promise<MenuItem> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<MenuRow>(`
    UPDATE menus SET verified_by = $2, verified_at = now(), updated_at = now()
    WHERE id = $1 RETURNING *
  `, [menuId, "홍길동 사장님"]);
  if (!result.rows[0]) throw new Error("MENU_NOT_FOUND");
  return menuFromRow(result.rows[0]);
}

export async function savePlaceQuestionReportToDatabase(
  draft: PlaceQuestionReportDraft,
  reporterToken: string,
): Promise<{ report: PublicPlaceReport; updatedExisting: boolean }> {
  if (reporterToken.length < 16 || reporterToken.length > 160) throw new Error("INVALID_REPORTER_TOKEN");
  const reporterHash = createHash("sha256").update(reporterToken).digest("hex");
  const report = createPlaceReport(draft, reporterHash);
  return withDatabaseTransaction(async (client) => {
    await client.query("DELETE FROM place_reports WHERE expires_at <= now()");
    const result = await client.query<PlaceReportRow>(`
      INSERT INTO place_reports(
        id, place_id, place_name, question_id, question_ko, question_en, response_mode,
        answer, answer_note, source_mode, reporter_hash, reported_at, expires_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (place_id, question_id, reporter_hash) DO UPDATE SET
        place_name = EXCLUDED.place_name,
        question_ko = EXCLUDED.question_ko,
        question_en = EXCLUDED.question_en,
        response_mode = EXCLUDED.response_mode,
        answer = EXCLUDED.answer,
        answer_note = EXCLUDED.answer_note,
        source_mode = EXCLUDED.source_mode,
        reported_at = EXCLUDED.reported_at,
        expires_at = EXCLUDED.expires_at
      RETURNING *, (xmax = 0) AS inserted
    `, [
      report.id, report.placeId, report.placeName, report.questionId, report.questionKo, report.questionEn,
      report.responseMode, report.answer, report.answerNote ?? null, report.sourceMode, report.reporterHash,
      report.reportedAt, report.expiresAt,
    ]);
    const saved = placeReportFromRow(result.rows[0]);
    return { report: publicPlaceReport(saved), updatedExisting: !result.rows[0].inserted };
  });
}

export async function getPlaceQuestionReportSummariesFromDatabase(placeId: string): Promise<PlaceQuestionReportSummary[]> {
  const result = await queryDatabase<PlaceReportRow>(`
    SELECT * FROM place_reports WHERE place_id = $1 AND expires_at > now() ORDER BY reported_at DESC
  `, [placeId]);
  return summarizePlaceReports(result.rows.map(placeReportFromRow), placeId);
}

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
