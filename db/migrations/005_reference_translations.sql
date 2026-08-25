CREATE TABLE IF NOT EXISTS menugen_dish_translations (
  dish_code text NOT NULL REFERENCES menugen_dishes(dish_code) ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('ko', 'en', 'ja', 'zh-CN', 'zh-TW')),
  name text NOT NULL,
  description text,
  search_name text NOT NULL,
  source text NOT NULL CHECK (source IN ('rda-menugen', 'kfood-guide-800', 'seoul-tourism', 'curated', 'ai-assisted')),
  quality_status text NOT NULL CHECK (quality_status IN ('official', 'source', 'auto-reviewed', 'review-needed')),
  source_ref text NOT NULL,
  candidate_count integer NOT NULL DEFAULT 1 CHECK (candidate_count >= 1),
  confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  validation_flags text[] NOT NULL DEFAULT '{}',
  source_digest text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dish_code, locale)
);

CREATE INDEX IF NOT EXISTS menugen_dish_translations_search_name_idx
  ON menugen_dish_translations(search_name);
CREATE INDEX IF NOT EXISTS menugen_dish_translations_locale_quality_idx
  ON menugen_dish_translations(locale, quality_status);

CREATE TABLE IF NOT EXISTS ingredient_translations (
  ingredient_key text NOT NULL,
  locale text NOT NULL CHECK (locale IN ('ko', 'en', 'ja', 'zh-CN', 'zh-TW')),
  name_ko text NOT NULL,
  name text NOT NULL,
  search_name text NOT NULL,
  source text NOT NULL CHECK (source IN ('rda-menugen', 'curated', 'ai-assisted')),
  quality_status text NOT NULL CHECK (quality_status IN ('official', 'source', 'auto-reviewed', 'review-needed')),
  candidate_count integer NOT NULL DEFAULT 1 CHECK (candidate_count >= 1),
  confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  validation_flags text[] NOT NULL DEFAULT '{}',
  source_digest text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ingredient_key, locale)
);

CREATE INDEX IF NOT EXISTS ingredient_translations_search_name_idx
  ON ingredient_translations(search_name);
CREATE INDEX IF NOT EXISTS ingredient_translations_locale_quality_idx
  ON ingredient_translations(locale, quality_status);
