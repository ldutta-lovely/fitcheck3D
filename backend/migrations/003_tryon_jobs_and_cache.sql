-- FitCheck 3D — Week 4 (Days 17–19): AI Virtual Try-On Jobs, Cache & Daily Quotas

CREATE TABLE IF NOT EXISTS tryon_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  provider_job_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  body_band TEXT NOT NULL CHECK (body_band IN ('slender', 'balanced', 'curvy', 'plus')),
  slot TEXT NOT NULL CHECK (slot IN ('top', 'bottom', 'dress')),
  product_url TEXT NOT NULL,
  garment_image_url TEXT,
  model_image_url TEXT,
  result_image_url TEXT,
  storage_key TEXT,
  cost_inr NUMERIC(8, 2) NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  error_message TEXT,
  cache_key TEXT,
  cached BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tryon_jobs_user_created ON tryon_jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tryon_result_cache (
  cache_key TEXT PRIMARY KEY,
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
  body_band TEXT NOT NULL CHECK (body_band IN ('slender', 'balanced', 'curvy', 'plus')),
  slot TEXT NOT NULL CHECK (slot IN ('top', 'bottom', 'dress')),
  product_url TEXT NOT NULL,
  result_image_url TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tryon_cache_expires_at ON tryon_result_cache (expires_at);

CREATE TABLE IF NOT EXISTS tryon_daily_usage (
  usage_key TEXT NOT NULL,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  request_count INTEGER NOT NULL DEFAULT 0,
  spend_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  PRIMARY KEY (usage_key, usage_date)
);
