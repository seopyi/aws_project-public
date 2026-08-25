ALTER TABLE scan_observations
  ADD COLUMN IF NOT EXISTS restaurant_hints jsonb;
