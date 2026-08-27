import type { PoolClient, QueryResultRow } from "pg";
import { createSeedState } from "@/data/seed";
import { withDatabaseTransaction } from "@/lib/db/pool";
import type {
  DishKnowledgeRecord,
  MenuItem,
  PlaceQuestionReport,
  Question,
  ScanObservation,
  ScanPlaceReference,
  ScanRestaurantHints,
} from "@/lib/types";

export interface MenuRow extends QueryResultRow {
  id: string;
  store_id: string;
  name: string;
  name_en: string;
  price: number;
  category: string;
  description: string;
  localized_descriptions: MenuItem["localizedDescriptions"] | null;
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

export interface QuestionRow extends QueryResultRow {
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

export interface PlaceReportRow extends QueryResultRow {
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

export interface DishKnowledgeRow extends QueryResultRow {
  id: string;
  normalized_name: string;
  normalized_aliases: string[];
  name_ko: string;
  name_en: string;
  category: string;
  description: string;
  localized_descriptions: DishKnowledgeRecord["localizedDescriptions"] | null;
  typical_spice_level: number;
  typical_ingredients: DishKnowledgeRecord["typicalIngredients"];
  culture_guide: DishKnowledgeRecord["cultureGuide"] | null;
  source: DishKnowledgeRecord["source"];
  localization_status: DishKnowledgeRecord["localizationStatus"];
  first_seen_at: Date | string;
  last_seen_at: Date | string;
  observation_count: number;
}

export interface ScanObservationRow extends QueryResultRow {
  id: string;
  observed_at: Date | string;
  menus: MenuItem[];
  restaurant_hints: ScanRestaurantHints | null;
  place_link_status: ScanObservation["placeLinkStatus"];
  place_candidate: ScanPlaceReference | null;
  confirmed_place: ScanPlaceReference | null;
}

export interface MenuSourceItemRow extends QueryResultRow {
  item_key: string;
  current_digest: string;
  current_payload: Record<string, unknown>;
  retired: boolean;
}

export function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function menuFromRow(row: MenuRow): MenuItem {
  return {
    id: row.id,
    storeId: row.store_id,
    name: row.name,
    nameEn: row.name_en,
    price: row.price,
    category: row.category,
    description: row.description,
    ...(row.localized_descriptions ? { localizedDescriptions: row.localized_descriptions } : {}),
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

export function questionFromRow(row: QuestionRow): Question {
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

export function placeReportFromRow(row: PlaceReportRow): PlaceQuestionReport {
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

export function dishKnowledgeFromRow(row: DishKnowledgeRow): DishKnowledgeRecord {
  return {
    id: row.id,
    normalizedName: row.normalized_name,
    normalizedAliases: row.normalized_aliases ?? [],
    nameKo: row.name_ko,
    nameEn: row.name_en,
    category: row.category,
    description: row.description,
    ...(row.localized_descriptions ? { localizedDescriptions: row.localized_descriptions } : {}),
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

export function scanObservationFromRow(row: ScanObservationRow): ScanObservation {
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

export async function upsertMenu(client: PoolClient, menu: MenuItem): Promise<void> {
  await client.query(`
    INSERT INTO menus(
      id, store_id, name, name_en, price, category, description, localized_descriptions, emoji, spice_level,
      ingredients, cross_contact, culture_guide, dish_knowledge, provenance,
      verification_claim, verified_by, verified_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18,now())
    ON CONFLICT (id) DO UPDATE SET
      store_id = EXCLUDED.store_id,
      name = EXCLUDED.name,
      name_en = EXCLUDED.name_en,
      price = EXCLUDED.price,
      category = EXCLUDED.category,
      description = EXCLUDED.description,
      localized_descriptions = EXCLUDED.localized_descriptions,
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
    menu.id, menu.storeId, menu.name, menu.nameEn, menu.price, menu.category, menu.description,
    JSON.stringify(menu.localizedDescriptions ?? {}), menu.emoji,
    menu.spiceLevel, JSON.stringify(menu.ingredients), JSON.stringify(menu.crossContact),
    menu.cultureGuide ? JSON.stringify(menu.cultureGuide) : null,
    menu.dishKnowledge ? JSON.stringify(menu.dishKnowledge) : null,
    menu.provenance ? JSON.stringify(menu.provenance) : null,
    menu.verificationClaim ? JSON.stringify(menu.verificationClaim) : null,
    menu.verifiedBy ?? null, menu.verifiedAt ?? null,
  ]);
}

export async function upsertDishKnowledge(client: PoolClient, record: DishKnowledgeRecord): Promise<void> {
  await client.query(`
    INSERT INTO dish_knowledge(
      id, normalized_name, normalized_aliases, name_ko, name_en, category, description, localized_descriptions, typical_spice_level,
      typical_ingredients, culture_guide, source, localization_status, first_seen_at,
      last_seen_at, observation_count, updated_at
    ) VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,now())
    ON CONFLICT (normalized_name) DO UPDATE SET
      id = EXCLUDED.id,
      normalized_aliases = EXCLUDED.normalized_aliases,
      name_ko = EXCLUDED.name_ko,
      name_en = EXCLUDED.name_en,
      category = EXCLUDED.category,
      description = EXCLUDED.description,
      localized_descriptions = EXCLUDED.localized_descriptions,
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
    JSON.stringify(record.localizedDescriptions ?? {}),
    record.typicalSpiceLevel, JSON.stringify(record.typicalIngredients),
    record.cultureGuide ? JSON.stringify(record.cultureGuide) : null,
    record.source, record.localizationStatus, record.firstSeenAt, record.lastSeenAt, record.observationCount,
  ]);
}

export async function ensureRuntimeSeedWithClient(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock($1)", [761348212]);
  const count = await client.query<{ count: number }>("SELECT count(*)::int AS count FROM menus");
  if (count.rows[0].count > 0) return;
  const seed = createSeedState();
  for (const menu of seed.menus) await upsertMenu(client, menu);
  for (const record of seed.dishKnowledge) await upsertDishKnowledge(client, record);
}

export async function ensureRuntimeSeed(): Promise<void> {
  await withDatabaseTransaction(ensureRuntimeSeedWithClient);
}
