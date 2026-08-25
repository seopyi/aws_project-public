CREATE TABLE IF NOT EXISTS seoul_tourism_dataset_imports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dataset_key text NOT NULL,
  source_name text NOT NULL,
  source_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  source_files jsonb NOT NULL DEFAULT '{}'::jsonb,
  locale_row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  quality_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  restaurant_count integer CHECK (restaurant_count IS NULL OR restaurant_count >= 0),
  menu_count integer CHECK (menu_count IS NULL OR menu_count >= 0),
  reference_link_count integer CHECK (reference_link_count IS NULL OR reference_link_count >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  error_message text,
  CHECK ((status = 'running' AND completed_at IS NULL)
      OR (status IN ('completed', 'failed') AND completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS seoul_tourism_dataset_imports_started_idx
  ON seoul_tourism_dataset_imports(started_at DESC);

CREATE TABLE IF NOT EXISTS seoul_tourism_restaurants (
  source_restaurant_id text PRIMARY KEY,
  name_ko text NOT NULL,
  name_en text,
  name_ja text,
  name_zh_cn text,
  name_zh_tw text,
  search_name_ko text NOT NULL,
  search_name_en text,
  search_name_ja text,
  search_name_zh_cn text,
  search_name_zh_tw text,
  region_ko text,
  region_en text,
  region_ja text,
  region_zh_cn text,
  region_zh_tw text,
  branch_ko text,
  branch_en text,
  branch_ja text,
  branch_zh_cn text,
  branch_zh_tw text,
  source_import_id bigint NOT NULL REFERENCES seoul_tourism_dataset_imports(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seoul_tourism_restaurants_search_name_ko_idx
  ON seoul_tourism_restaurants(search_name_ko);
CREATE INDEX IF NOT EXISTS seoul_tourism_restaurants_search_name_en_idx
  ON seoul_tourism_restaurants(search_name_en);
CREATE INDEX IF NOT EXISTS seoul_tourism_restaurants_search_name_ja_idx
  ON seoul_tourism_restaurants(search_name_ja);
CREATE INDEX IF NOT EXISTS seoul_tourism_restaurants_search_name_zh_cn_idx
  ON seoul_tourism_restaurants(search_name_zh_cn);
CREATE INDEX IF NOT EXISTS seoul_tourism_restaurants_search_name_zh_tw_idx
  ON seoul_tourism_restaurants(search_name_zh_tw);

CREATE TABLE IF NOT EXISTS seoul_tourism_menus (
  source_menu_id text PRIMARY KEY,
  source_restaurant_id text NOT NULL REFERENCES seoul_tourism_restaurants(source_restaurant_id)
    DEFERRABLE INITIALLY DEFERRED,
  source_row_number integer NOT NULL CHECK (source_row_number >= 1),
  name_ko text NOT NULL,
  name_en text,
  name_ja text,
  name_zh_cn text,
  name_zh_tw text,
  search_name_ko text NOT NULL,
  search_name_en text,
  search_name_ja text,
  search_name_zh_cn text,
  search_name_zh_tw text,
  description_ko text,
  description_en text,
  description_ja text,
  description_zh_cn text,
  description_zh_tw text,
  category_major_ko text,
  category_major_en text,
  category_major_ja text,
  category_major_zh_cn text,
  category_major_zh_tw text,
  category_minor_ko text,
  category_minor_en text,
  category_minor_ja text,
  category_minor_zh_cn text,
  category_minor_zh_tw text,
  source_import_id bigint NOT NULL REFERENCES seoul_tourism_dataset_imports(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS seoul_tourism_menus_source_row_idx
  ON seoul_tourism_menus(source_row_number);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_restaurant_idx
  ON seoul_tourism_menus(source_restaurant_id);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_search_name_ko_idx
  ON seoul_tourism_menus(search_name_ko);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_search_name_en_idx
  ON seoul_tourism_menus(search_name_en);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_search_name_ja_idx
  ON seoul_tourism_menus(search_name_ja);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_search_name_zh_cn_idx
  ON seoul_tourism_menus(search_name_zh_cn);
CREATE INDEX IF NOT EXISTS seoul_tourism_menus_search_name_zh_tw_idx
  ON seoul_tourism_menus(search_name_zh_tw);

CREATE TABLE IF NOT EXISTS seoul_tourism_menu_dish_links (
  source_menu_id text NOT NULL REFERENCES seoul_tourism_menus(source_menu_id) ON DELETE CASCADE,
  dish_code text NOT NULL REFERENCES menugen_dishes(dish_code) ON DELETE CASCADE,
  match_method text NOT NULL CHECK (match_method = 'normalized-name-exact'),
  evidence_scope text NOT NULL CHECK (evidence_scope = 'generic-dish-reference-only'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_menu_id, dish_code)
);

CREATE INDEX IF NOT EXISTS seoul_tourism_menu_dish_links_dish_idx
  ON seoul_tourism_menu_dish_links(dish_code);

COMMENT ON TABLE seoul_tourism_menus IS
  '서울관광재단 식당별 다국어 메뉴. 설명은 원문 보존용이며 특정 매장의 전체 재료나 알레르기 안전을 보증하지 않는다.';
COMMENT ON TABLE seoul_tourism_menu_dish_links IS
  '한국어 정규화명 정확 일치로 연결한 일반 음식 참고 근거. 특정 식당 레시피 검증으로 사용하지 않는다.';
