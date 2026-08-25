CREATE TABLE IF NOT EXISTS place_data_links (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kakao_place_id text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('seoul-tourism-restaurant', 'franchise-brand')),
  target_id text NOT NULL,
  link_status text NOT NULL CHECK (link_status IN ('auto-exact', 'manual-confirmed')),
  match_method text NOT NULL CHECK (match_method IN ('name-branch-district-exact', 'brand-alias-exact', 'manual')),
  match_signals jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(match_signals) = 'array'),
  kakao_place_name text NOT NULL,
  kakao_category_name text NOT NULL DEFAULT '',
  kakao_address_name text NOT NULL DEFAULT '',
  kakao_road_address_name text NOT NULL DEFAULT '',
  kakao_phone text NOT NULL DEFAULT '',
  kakao_longitude double precision NOT NULL,
  kakao_latitude double precision NOT NULL,
  source_data_version text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kakao_place_id, target_type)
);

CREATE UNIQUE INDEX IF NOT EXISTS place_data_links_tourism_target_unique_idx
  ON place_data_links(target_id)
  WHERE target_type = 'seoul-tourism-restaurant';

CREATE INDEX IF NOT EXISTS place_data_links_target_idx
  ON place_data_links(target_type, target_id);

CREATE INDEX IF NOT EXISTS place_data_links_last_seen_idx
  ON place_data_links(last_seen_at DESC);

COMMENT ON TABLE place_data_links IS
  '카카오 장소와 외부 데이터 엔터티의 검증된 동일성 링크. 장소 동일성만 나타내며 메뉴의 현재 판매·재료·알레르기 안전을 보증하지 않는다.';
COMMENT ON COLUMN place_data_links.match_signals IS
  '자동 또는 수동 확정에 사용한 감사 가능한 신호 배열. 모호한 후보는 이 테이블에 확정 링크로 저장하지 않는다.';
