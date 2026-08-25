CREATE TABLE IF NOT EXISTS menu_source_sync_runs (
  id text PRIMARY KEY,
  source_key text NOT NULL,
  source_version text NOT NULL,
  source_digest text NOT NULL,
  status text NOT NULL CHECK (status IN ('completed')),
  new_count integer NOT NULL DEFAULT 0 CHECK (new_count >= 0),
  changed_count integer NOT NULL DEFAULT 0 CHECK (changed_count >= 0),
  unchanged_count integer NOT NULL DEFAULT 0 CHECK (unchanged_count >= 0),
  retired_count integer NOT NULL DEFAULT 0 CHECK (retired_count >= 0),
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_key, source_version, source_digest)
);

CREATE INDEX IF NOT EXISTS menu_source_sync_runs_source_idx
  ON menu_source_sync_runs(source_key, completed_at DESC);

CREATE TABLE IF NOT EXISTS menu_source_items (
  source_key text NOT NULL,
  item_key text NOT NULL,
  current_digest text NOT NULL,
  current_payload jsonb NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  last_run_id text NOT NULL REFERENCES menu_source_sync_runs(id),
  PRIMARY KEY (source_key, item_key)
);

CREATE INDEX IF NOT EXISTS menu_source_items_active_idx
  ON menu_source_items(source_key, retired_at, item_key);

CREATE TABLE IF NOT EXISTS menu_source_item_changes (
  run_id text NOT NULL REFERENCES menu_source_sync_runs(id) ON DELETE CASCADE,
  source_key text NOT NULL,
  item_key text NOT NULL,
  change_type text NOT NULL CHECK (change_type IN ('new', 'changed', 'unchanged', 'retired')),
  previous_digest text,
  current_digest text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, item_key)
);

CREATE INDEX IF NOT EXISTS menu_source_item_changes_lookup_idx
  ON menu_source_item_changes(source_key, item_key, recorded_at DESC);
