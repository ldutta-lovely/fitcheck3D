import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

/**
 * Applies pending SQL migration files in lexical order inside individual transactions.
 */
export async function runMigrations(pool) {
  if (!pool) {
    throw new Error('Cannot run migrations: DATABASE_URL is not configured.');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const entries = await fs.readdir(MIGRATIONS_DIR);
  const files = entries.filter((f) => f.endsWith('.sql')).sort();
  const appliedRes = await pool.query('SELECT filename FROM schema_migrations');
  const appliedSet = new Set(appliedRes.rows.map((r) => r.filename));

  const newlyApplied = [];
  for (const filename of files) {
    if (appliedSet.has(filename)) continue;
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, filename), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      newlyApplied.push(filename);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  return newlyApplied;
}

// Allow running directly via `npm run migrate`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = getPool();
  runMigrations(pool)
    .then((applied) => {
      console.log(
        applied.length
          ? `[migrate] applied: ${applied.join(', ')}`
          : '[migrate] database is up to date'
      );
      return closePool();
    })
    .catch(async (err) => {
      console.error('[migrate] failed:', err.message);
      await closePool();
      process.exit(1);
    });
}
