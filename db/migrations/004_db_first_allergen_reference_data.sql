CREATE TABLE IF NOT EXISTS reference_sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('rda-menugen', 'mfds-c002')),
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  rows_received integer NOT NULL DEFAULT 0 CHECK (rows_received >= 0),
  rows_upserted integer NOT NULL DEFAULT 0 CHECK (rows_upserted >= 0),
  source_total integer CHECK (source_total IS NULL OR source_total >= 0),
  error_message text,
  CHECK ((status = 'running' AND completed_at IS NULL)
      OR (status IN ('completed', 'failed') AND completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS reference_sync_runs_source_started_idx
  ON reference_sync_runs(source, started_at DESC);

CREATE TABLE IF NOT EXISTS menugen_dishes (
  dish_code text PRIMARY KEY,
  name_ko text NOT NULL,
  normalized_name text NOT NULL,
  category text,
  weight_grams numeric,
  raw_payload jsonb NOT NULL,
  sync_run_id bigint NOT NULL REFERENCES reference_sync_runs(id),
  source_updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS menugen_dishes_normalized_name_idx ON menugen_dishes(normalized_name);
CREATE INDEX IF NOT EXISTS menugen_dishes_sync_run_idx ON menugen_dishes(sync_run_id);

CREATE TABLE IF NOT EXISTS menugen_ingredients (
  dish_code text NOT NULL REFERENCES menugen_dishes(dish_code) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence >= 1),
  ingredient_code text,
  name_ko text NOT NULL,
  name_en text,
  normalized_name text NOT NULL,
  weight_grams numeric,
  allergen_info text,
  allergen_ids text[] NOT NULL DEFAULT '{}',
  food_group text,
  source_label text,
  raw_payload jsonb NOT NULL,
  sync_run_id bigint NOT NULL REFERENCES reference_sync_runs(id),
  source_updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dish_code, sequence)
);

CREATE INDEX IF NOT EXISTS menugen_ingredients_normalized_name_idx ON menugen_ingredients(normalized_name);
CREATE INDEX IF NOT EXISTS menugen_ingredients_allergen_ids_idx ON menugen_ingredients USING gin(allergen_ids);
CREATE INDEX IF NOT EXISTS menugen_ingredients_sync_run_idx ON menugen_ingredients(sync_run_id);

CREATE TABLE IF NOT EXISTS mfds_c002_materials (
  source_key text PRIMARY KEY,
  report_no text NOT NULL,
  product_name text NOT NULL,
  normalized_product_name text NOT NULL,
  raw_material_name text NOT NULL,
  normalized_raw_material_name text NOT NULL,
  raw_material_order text,
  allergen_ids text[] NOT NULL DEFAULT '{}',
  business_name text,
  license_no text,
  permitted_at text,
  changed_at text,
  raw_payload jsonb NOT NULL,
  sync_run_id bigint NOT NULL REFERENCES reference_sync_runs(id),
  source_updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mfds_c002_product_name_idx ON mfds_c002_materials(normalized_product_name);
CREATE INDEX IF NOT EXISTS mfds_c002_material_name_idx ON mfds_c002_materials(normalized_raw_material_name);
CREATE INDEX IF NOT EXISTS mfds_c002_allergen_ids_idx ON mfds_c002_materials USING gin(allergen_ids);
CREATE INDEX IF NOT EXISTS mfds_c002_sync_run_idx ON mfds_c002_materials(sync_run_id);

CREATE TABLE IF NOT EXISTS ingredient_allergen_evidence (
  ingredient_key text NOT NULL,
  ingredient_name text NOT NULL,
  allergen_id text NOT NULL CHECK (allergen_id IN (
    'egg', 'milk', 'buckwheat', 'peanut', 'soy', 'wheat', 'mackerel', 'crab', 'shrimp',
    'pork', 'peach', 'tomato', 'sulfites', 'walnut', 'chicken', 'beef', 'squid', 'shellfish', 'pine-nut'
  )),
  source text NOT NULL CHECK (source IN ('taxonomy', 'rda-menugen', 'mfds-c002')),
  source_ref text NOT NULL,
  detail text NOT NULL,
  confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ingredient_key, allergen_id, source, source_ref)
);

CREATE INDEX IF NOT EXISTS ingredient_allergen_evidence_lookup_idx
  ON ingredient_allergen_evidence(ingredient_key, allergen_id);
