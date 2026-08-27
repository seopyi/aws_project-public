ALTER TABLE menus
  ADD COLUMN IF NOT EXISTS localized_descriptions jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE menus
  DROP CONSTRAINT IF EXISTS menus_localized_descriptions_object_check;

ALTER TABLE menus
  ADD CONSTRAINT menus_localized_descriptions_object_check
  CHECK (jsonb_typeof(localized_descriptions) = 'object');
