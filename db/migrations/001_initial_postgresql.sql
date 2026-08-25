CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_imports (
  id text PRIMARY KEY,
  schema_version integer NOT NULL,
  source_digest text NOT NULL,
  generated_at timestamptz NOT NULL,
  meta jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS official_menus (
  id text PRIMARY KEY,
  category text NOT NULL,
  romanization text NOT NULL,
  search_text text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS menu_translations (
  menu_id text NOT NULL REFERENCES official_menus(id) ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('ko', 'en', 'ja', 'zh-CN', 'zh-TW')),
  name text NOT NULL,
  description text NOT NULL,
  search_name text NOT NULL,
  PRIMARY KEY (menu_id, locale)
);

CREATE INDEX IF NOT EXISTS menu_translations_search_name_idx ON menu_translations(search_name);

CREATE TABLE IF NOT EXISTS recipes (
  id text PRIMARY KEY,
  name_ko text NOT NULL,
  summary_ko text NOT NULL,
  cuisine text NOT NULL,
  dish_type text NOT NULL,
  cooking_time_minutes integer,
  calories_kcal integer,
  servings integer,
  difficulty text NOT NULL,
  ingredient_category text,
  estimated_cost_krw integer,
  official_menu_id text REFERENCES official_menus(id) ON DELETE SET NULL,
  translation_status text NOT NULL CHECK (translation_status IN ('official', 'review-needed')),
  search_text text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS recipes_official_menu_id_idx ON recipes(official_menu_id);
CREATE INDEX IF NOT EXISTS recipes_translation_status_idx ON recipes(translation_status);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  recipe_id text NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  sequence integer NOT NULL,
  name_ko text NOT NULL,
  quantity text,
  role_code text,
  role text,
  PRIMARY KEY (recipe_id, sequence)
);

CREATE INDEX IF NOT EXISTS recipe_ingredients_name_ko_idx ON recipe_ingredients(name_ko);

CREATE TABLE IF NOT EXISTS menus (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  name text NOT NULL,
  name_en text NOT NULL,
  price integer NOT NULL CHECK (price >= 0),
  category text NOT NULL,
  description text NOT NULL,
  emoji text NOT NULL,
  spice_level integer NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  cross_contact jsonb NOT NULL DEFAULT '[]'::jsonb,
  culture_guide jsonb,
  dish_knowledge jsonb,
  provenance jsonb,
  verification_claim jsonb,
  verified_by text,
  verified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS menus_store_id_idx ON menus(store_id);

CREATE TABLE IF NOT EXISTS questions (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  menu_id text NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
  text_ko text NOT NULL,
  text_en text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'answered')),
  answer boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  CHECK ((status = 'pending' AND answer IS NULL AND answered_at IS NULL)
      OR (status = 'answered' AND answer IS NOT NULL AND answered_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS questions_store_status_idx ON questions(store_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS questions_one_pending_per_menu_idx
  ON questions(menu_id) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS place_reports (
  id text PRIMARY KEY,
  place_id text NOT NULL,
  place_name text NOT NULL,
  question_id text NOT NULL,
  question_ko text NOT NULL,
  question_en text NOT NULL,
  response_mode text NOT NULL CHECK (response_mode IN ('yes-no', 'open')),
  answer text NOT NULL CHECK (answer IN ('yes', 'no', 'answered', 'unsure')),
  answer_note text,
  source_mode text NOT NULL CHECK (source_mode IN ('fixture', 'live')),
  reporter_hash text NOT NULL,
  reported_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (place_id, question_id, reporter_hash)
);

CREATE INDEX IF NOT EXISTS place_reports_place_expiry_idx ON place_reports(place_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS place_reports_expiry_idx ON place_reports(expires_at);

CREATE TABLE IF NOT EXISTS dish_knowledge (
  id text PRIMARY KEY,
  normalized_name text NOT NULL UNIQUE,
  name_ko text NOT NULL,
  name_en text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  typical_spice_level integer NOT NULL CHECK (typical_spice_level BETWEEN 0 AND 5),
  typical_ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  culture_guide jsonb,
  source text NOT NULL CHECK (source IN ('curated', 'ai-generated')),
  localization_status text NOT NULL CHECK (localization_status IN ('official', 'review-needed')),
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  observation_count integer NOT NULL CHECK (observation_count >= 1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scan_observations (
  id text PRIMARY KEY,
  observed_at timestamptz NOT NULL,
  menus jsonb NOT NULL,
  place_link_status text NOT NULL CHECK (place_link_status IN ('unlinked', 'candidate', 'confirmed', 'dismissed')),
  place_candidate jsonb,
  confirmed_place jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scan_observations_observed_at_idx ON scan_observations(observed_at DESC);
