import pg from 'pg';
import { getEnv } from '../config/env.js';

const { Pool } = pg;

let pool = null;

/**
 * Returns a shared PostgreSQL connection pool when DATABASE_URL is configured.
 */
export function getPool() {
  if (pool) return pool;
  const env = getEnv();
  if (!env.databaseUrl) return null;

  pool = new Pool({
    connectionString: env.databaseUrl,
    ssl: env.pgSsl ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 2500,
    idleTimeoutMillis: 10000,
    max: 10,
  });

  pool.on('error', (err) => {
    console.error('[pg-pool] unexpected idle client error:', err.message);
  });

  return pool;
}

/**
 * Probes PostgreSQL connectivity without crashing the API if Postgres is offline locally.
 */
export async function checkDatabaseHealth() {
  const activePool = getPool();
  if (!activePool) {
    return {
      ok: false,
      status: 'unconfigured',
      message: 'DATABASE_URL is not set',
    };
  }

  const startedAt = Date.now();
  try {
    const result = await activePool.query('SELECT NOW() AS server_time');
    return {
      ok: true,
      status: 'connected',
      latencyMs: Date.now() - startedAt,
      serverTime: result.rows[0]?.server_time ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'disconnected',
      latencyMs: Date.now() - startedAt,
      error: err.message,
    };
  }
}

/**
 * Closes the shared PostgreSQL pool gracefully during shutdown.
 */
export async function closePool() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
