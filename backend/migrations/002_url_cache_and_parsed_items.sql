-- FitCheck 3D — Week 3 (Days 12–13): Parsed URL Cache & Persistent Parsed Items

CREATE TABLE IF NOT EXISTS parsed_url_cache (
  canonical_url TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  payload JSONB NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live_metadata', 'slug_fallback', 'hybrid')),
  confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_parsed_url_cache_item_id ON parsed_url_cache (item_id);
CREATE INDEX IF NOT EXISTS idx_parsed_url_cache_expires_at ON parsed_url_cache (expires_at);
