ALTER TABLE dish_knowledge
  ADD COLUMN IF NOT EXISTS normalized_aliases jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE dish_knowledge
  ADD CONSTRAINT dish_knowledge_normalized_aliases_array_check
  CHECK (jsonb_typeof(normalized_aliases) = 'array');

CREATE INDEX IF NOT EXISTS dish_knowledge_normalized_aliases_gin_idx
  ON dish_knowledge USING gin(normalized_aliases);
