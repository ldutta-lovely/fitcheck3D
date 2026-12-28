import 'dotenv/config';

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

  const databaseUrl = (source.DATABASE_URL || '').trim();
  const storageModeRaw = (source.STORAGE_MODE || 'auto').toLowerCase();
  const storageMode = ['postgres', 'memory', 'auto'].includes(storageModeRaw)
    ? storageModeRaw
    : 'auto';

  const authSecret = (source.AUTH_SECRET || '').trim() || (nodeEnv === 'production' ? '' : DEV_FALLBACK_SECRET);
  if (nodeEnv === 'production' && authSecret.length < 32) {
    throw new Error('AUTH_SECRET must be set to at least 32 characters in production.');
  }

  const ttlRaw = Number(source.AUTH_TTL_SECONDS || 604800);
  const authTtlSeconds = Number.isFinite(ttlRaw) && ttlRaw >= 60 ? ttlRaw : 604800;
  const parseCacheTtlRaw = Number(source.PARSE_CACHE_TTL_MS || 21600000);
  const parseCacheTtlMs =
    Number.isFinite(parseCacheTtlRaw) && parseCacheTtlRaw >= 1000 ? parseCacheTtlRaw : 21600000;

  return {
    port,
    nodeEnv,
    corsOrigins,
    databaseUrl,
    pgSsl: String(source.PG_SSL || 'false').toLowerCase() === 'true',
    storageMode,
    authSecret,
    authTtlSeconds,
    parseCacheTtlMs,
    amazonTag: (source.AMAZON_TAG || 'fitcheck3d-21').trim(),
    cuelinksPid: (source.CUELINKS_PID || 'FITCHECK_PID').trim(),
    admitadCode: (source.ADMITAD_CODE || 'fitcheck3d').trim(),
    meeshoCreatorId: (source.MEESHO_CREATOR_ID || 'fitcheck3d').trim(),
  };
}
