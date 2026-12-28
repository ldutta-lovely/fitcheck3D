import 'dotenv/config';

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

  return {
    port,
    nodeEnv,
    corsOrigins,
    databaseUrl: (source.DATABASE_URL || '').trim(),
    pgSsl: String(source.PG_SSL || 'false').toLowerCase() === 'true',
  };
}
