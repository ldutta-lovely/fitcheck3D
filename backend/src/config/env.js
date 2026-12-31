import 'dotenv/config';
import { parseCurrencyRatesConfig } from '../services/currencyService.js';

const DEV_FALLBACK_SECRET = 'fitcheck3d-dev-only-insecure-secret-change-me';

/**
 * Loads and normalizes backend environment configuration.
 */
export function getEnv(source = process.env) {
  const portRaw = Number(source.PORT || 4000);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 4000;
  const nodeEnv = source.NODE_ENV || 'development';
  const corsOrigins = (source.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const trustProxyRaw = (source.TRUST_PROXY || 'false').trim().toLowerCase();
  const trustProxyNum = Number(trustProxyRaw);
  const trustProxy =
    trustProxyRaw === 'true'
      ? true
      : Number.isInteger(trustProxyNum) && trustProxyNum > 0
      ? trustProxyNum
      : false;

  const databaseUrl = (source.DATABASE_URL || '').trim();
  const storageModeRaw = (source.STORAGE_MODE || 'auto').toLowerCase();
  const storageMode = ['postgres', 'memory', 'auto'].includes(storageModeRaw)
    ? storageModeRaw
    : 'auto';

  const authSecret = (source.AUTH_SECRET || '').trim() || (nodeEnv === 'production' ? '' : DEV_FALLBACK_SECRET);
  if (nodeEnv === 'production' && authSecret.length < 32) {
    throw new Error('AUTH_SECRET must be set to at least 32 characters in production.');
  }
  if (nodeEnv === 'production' && (corsOrigins.length === 0 || corsOrigins.includes('*'))) {
    throw new Error('CORS_ORIGIN must explicitly list allowed origins and cannot be "*" in production.');
  }
  const partnerConsoleKey = (source.PARTNER_CONSOLE_KEY || '').trim();
  if (nodeEnv === 'production' && partnerConsoleKey.length > 0 && partnerConsoleKey.length < 24) {
    throw new Error('PARTNER_CONSOLE_KEY must be at least 24 characters in production.');
  }

  const ttlRaw = Number(source.AUTH_TTL_SECONDS || 604800);
  const authTtlSeconds = Number.isFinite(ttlRaw) && ttlRaw >= 60 ? ttlRaw : 604800;
  const parseCacheTtlRaw = Number(source.PARSE_CACHE_TTL_MS || 21600000);
  const parseCacheTtlMs =
    Number.isFinite(parseCacheTtlRaw) && parseCacheTtlRaw >= 1000 ? parseCacheTtlRaw : 21600000;

  const tryonProviderRaw = (source.TRYON_PROVIDER || 'mock').trim().toLowerCase();
  const tryonProvider = ['mock', 'fashn', 'fal', 'replicate', 'idm_vton'].includes(tryonProviderRaw)
    ? tryonProviderRaw
    : 'mock';
  const numOpt = (raw, fallback, min = 0) => {
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min ? n : fallback;
  };

  return {
    port,
    nodeEnv,
    corsOrigins,
    trustProxy,
    databaseUrl,
    pgSsl: String(source.PG_SSL || 'false').toLowerCase() === 'true',
    storageMode,
    authSecret,
    authTtlSeconds,
    parseCacheTtlMs,
    tryon: {
      provider: tryonProvider,
      apiKey: (source.TRYON_API_KEY || '').trim(),
      webhookSecret: (source.TRYON_WEBHOOK_SECRET || '').trim(),
      costPerRunInr: numOpt(source.TRYON_COST_PER_RUN_INR, 6, 0),
      maxCostInr: numOpt(source.TRYON_MAX_COST_INR, 15, 0),
      dailyUserQuota: Math.floor(numOpt(source.TRYON_DAILY_USER_QUOTA, 5, 1)),
      dailyAnonQuota: Math.floor(numOpt(source.TRYON_DAILY_ANON_QUOTA, 2, 1)),
      dailySpendCapInr: numOpt(source.TRYON_DAILY_SPEND_CAP_INR, 500, 0),
      cacheTtlMs: Math.floor(numOpt(source.TRYON_CACHE_TTL_MS, 86400000, 1000)),
      providerTimeoutMs: Math.floor(numOpt(source.TRYON_PROVIDER_TIMEOUT_MS, 10000, 500)),
      storageDir: (source.TRYON_STORAGE_DIR || './storage/tryon').trim(),
      referenceBaseUrl: (source.TRYON_REFERENCE_BASE_URL || '').trim(),
    },
    amazonTag: (source.AMAZON_TAG || 'fitcheck3d-21').trim(),
    cuelinksPid: (source.CUELINKS_PID || 'FITCHECK_PID').trim(),
    admitadCode: (source.ADMITAD_CODE || 'fitcheck3d').trim(),
    meeshoCreatorId: (source.MEESHO_CREATOR_ID || 'fitcheck3d').trim(),
    earnkaroId: (source.EARNKARO_ID || '').trim(),
    partnerConsoleKey,
    legalContactEmail: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(source.LEGAL_CONTACT_EMAIL || '').trim())
      ? String(source.LEGAL_CONTACT_EMAIL).trim()
      : 'compliance@fitcheck3d.app',
    monitoring: {
      sentryDsn: (source.SENTRY_DSN || '').trim(),
      alertLatencyMs: Math.floor(numOpt(source.ALERT_LATENCY_MS, 1500, 50)),
      alertWebhookUrl: (source.ALERT_WEBHOOK_URL || '').trim(),
      backupDir: (source.BACKUP_DIR || './backups').trim() || './backups',
      backupRetentionDays: Math.floor(numOpt(source.BACKUP_RETENTION_DAYS, 14, 1)),
      backupScheduleIntervalMs: (() => {
        const raw = Number(source.BACKUP_SCHEDULE_INTERVAL_MS || 0);
        return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
      })(),
    },
    cdnAssetBaseUrl: (source.CDN_ASSET_BASE_URL || '').trim(),
    currencyRates: parseCurrencyRatesConfig(source.CURRENCY_RATES_JSON),
  };
}
