-- Day 32 (v1.1): Async VTON provider webhook tracking and quota refund attribution

ALTER TABLE tryon_jobs
  ADD COLUMN IF NOT EXISTS usage_key TEXT,
  ADD COLUMN IF NOT EXISTS reserved_cost_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS webhook_received_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tryon_jobs_provider_job_id
  ON tryon_jobs (provider, provider_job_id)
  WHERE provider_job_id IS NOT NULL;
