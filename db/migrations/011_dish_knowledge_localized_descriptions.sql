ALTER TABLE dish_knowledge
  ADD COLUMN IF NOT EXISTS localized_descriptions jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE dish_knowledge
  DROP CONSTRAINT IF EXISTS dish_knowledge_localized_descriptions_object_check;

ALTER TABLE dish_knowledge
  ADD CONSTRAINT dish_knowledge_localized_descriptions_object_check
  CHECK (jsonb_typeof(localized_descriptions) = 'object');
