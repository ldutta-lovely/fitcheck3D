-- FitCheck 3D — Initial PostgreSQL Schema (Member 2: Day 2)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'partner', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS body_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Primary Profile',
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  height_cm INTEGER NOT NULL CHECK (height_cm BETWEEN 122 AND 198),
  weight_kg NUMERIC(5, 1) NOT NULL CHECK (weight_kg BETWEEN 35 AND 150),
  shape TEXT NOT NULL DEFAULT 'balanced',
  skin_tone_id TEXT NOT NULL DEFAULT 'wheatish',
  fit_pref TEXT NOT NULL DEFAULT 'regular' CHECK (fit_pref IN ('snug', 'regular', 'relaxed', 'oversized')),
  custom_measurements JSONB,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_body_profiles_user_id ON body_profiles (user_id);

CREATE TABLE IF NOT EXISTS saved_looks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES body_profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  swatch TEXT NOT NULL DEFAULT '#1a1917',
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  height_cm INTEGER NOT NULL CHECK (height_cm BETWEEN 122 AND 198),
  weight_kg NUMERIC(5, 1) NOT NULL CHECK (weight_kg BETWEEN 35 AND 150),
  shape TEXT NOT NULL DEFAULT 'balanced',
  skin_tone_id TEXT NOT NULL DEFAULT 'wheatish',
  fit_pref TEXT NOT NULL DEFAULT 'regular' CHECK (fit_pref IN ('snug', 'regular', 'relaxed', 'oversized')),
  active_outfit_mode TEXT NOT NULL DEFAULT 'separates' CHECK (active_outfit_mode IN ('separates', 'dress')),
  custom_measurements JSONB,
  top_item JSONB,
  bottom_item JSONB,
  dress_item JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_looks_user_id ON saved_looks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS brand_size_charts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  slot TEXT NOT NULL CHECK (slot IN ('top', 'bottom', 'dress')),
  size_label TEXT NOT NULL,
  chest_min_cm NUMERIC(5, 1),
  chest_max_cm NUMERIC(5, 1),
  waist_min_cm NUMERIC(5, 1),
  waist_max_cm NUMERIC(5, 1),
  hip_min_cm NUMERIC(5, 1),
  hip_max_cm NUMERIC(5, 1),
  source_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand, gender, slot, size_label)
);

CREATE TABLE IF NOT EXISTS catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  title TEXT NOT NULL,
  brand TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('myntra', 'amazon', 'flipkart', 'meesho', 'ajio', 'other')),
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  slot TEXT NOT NULL CHECK (slot IN ('top', 'bottom', 'dress')),
  style TEXT NOT NULL,
  color TEXT,
  pattern TEXT DEFAULT 'cotton',
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  mrp_inr INTEGER CHECK (mrp_inr IS NULL OR mrp_inr >= 0),
  rating NUMERIC(3, 2),
  commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 8.0,
  fabric TEXT,
  product_url TEXT NOT NULL,
  image_url TEXT,
  size_chart_brand TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_filter
  ON catalog_items (gender, platform, slot, is_active);

CREATE TABLE IF NOT EXISTS affiliate_clicks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  catalog_item_id UUID REFERENCES catalog_items(id) ON DELETE SET NULL,
  item_ref TEXT,
  title TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('myntra', 'amazon', 'flipkart', 'meesho', 'ajio', 'other')),
  price_inr INTEGER NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  est_commission_inr NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (est_commission_inr >= 0),
  recommended_size TEXT,
  target_url TEXT NOT NULL,
  sub_id TEXT NOT NULL,
  referrer TEXT,
  user_agent TEXT,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_created_at ON affiliate_clicks (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_platform ON affiliate_clicks (platform, created_at DESC);
