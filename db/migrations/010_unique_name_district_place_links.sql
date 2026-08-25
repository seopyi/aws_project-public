ALTER TABLE place_data_links
  DROP CONSTRAINT IF EXISTS place_data_links_match_method_check;

ALTER TABLE place_data_links
  ADD CONSTRAINT place_data_links_match_method_check
  CHECK (match_method IN ('name-branch-district-exact', 'name-district-unique', 'brand-alias-exact', 'manual'));

UPDATE place_data_links
SET match_method = 'name-district-unique'
WHERE target_type = 'seoul-tourism-restaurant'
  AND link_status = 'auto-exact'
  AND match_signals ? 'unique-name-district';
