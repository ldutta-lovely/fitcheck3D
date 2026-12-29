import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { getEnv } from '../config/env.js';
import { closePool, getPool } from './pool.js';

const gzipAsync = promisify(gzip);

const BACKUP_TABLES = [
  'users',
  'body_profiles',
  'saved_looks',
  'catalog_items',
  'brand_size_charts',
  'affiliate_clicks',
  'parsed_url_cache',
  'tryon_jobs',
  'tryon_result_cache',
  'tryon_daily_usage',
];

const BACKUP_FILE_RE = /^fitcheck-backup-[a-zA-Z0-9_-]+\.json\.gz$/;

/**
 * Deletes backup archives and SHA-256 manifests older than `retentionDays` inside `backupDir`.
 */
export async function pruneOldBackups(backupDir, retentionDays = 14) {
  const resolvedDir = path.resolve(backupDir);
  const cutoffMs = Date.now() - Math.max(1, retentionDays) * 86400000;
  let entries = [];
  try {
    entries = await fs.readdir(resolvedDir);
  } catch {
    return [];
  }

  const removed = [];
  for (const name of entries) {
    if (!BACKUP_FILE_RE.test(name)) continue;
    const fullPath = path.join(resolvedDir, name);
    if (!fullPath.startsWith(resolvedDir + path.sep)) continue;
    const stat = await fs.stat(fullPath);
    if (stat.mtimeMs < cutoffMs) {
      await fs.unlink(fullPath);
      removed.push(name);
      const shaPath = `${fullPath}.sha256`;
      await fs.unlink(shaPath).catch(() => {});
    }
  }
  return removed;
}

/**
 * Exports a compressed JSON backup snapshot + SHA-256 manifest from PostgreSQL or an injected snapshot provider.
 */
export async function createDatabaseBackup({
  pool,
  snapshotProvider = null,
  backupDir = './backups',
  retentionDays = 14,
} = {}) {
  if (!pool && !snapshotProvider) {
    throw new Error('Cannot create backup: DATABASE_URL is not configured.');
  }

  const resolvedDir = path.resolve(backupDir);
  await fs.mkdir(resolvedDir, { recursive: true });

  const tables = {};
  const tableCounts = {};
  if (snapshotProvider) {
    const provided = await snapshotProvider();
    for (const tbl of BACKUP_TABLES) {
      const rows = Array.isArray(provided[tbl]) ? provided[tbl] : [];
      tables[tbl] = rows;
      tableCounts[tbl] = rows.length;
    }
  } else {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      for (const tbl of BACKUP_TABLES) {
        const res = await client.query(`SELECT * FROM ${tbl}`);
        tables[tbl] = res.rows;
        tableCounts[tbl] = res.rowCount;
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `fitcheck-backup-${stamp}.json.gz`;
  const filePath = path.join(resolvedDir, filename);
  const payload = JSON.stringify({
    service: 'fitcheck-3d-backend',
    createdAt: new Date().toISOString(),
    tableCounts,
    tables,
  });
  const compressed = await gzipAsync(Buffer.from(payload, 'utf8'));
  const checksumSha256 = crypto.createHash('sha256').update(compressed).digest('hex');

  await fs.writeFile(filePath, compressed, { mode: 0o600 });
  await fs.writeFile(`${filePath}.sha256`, `${checksumSha256}  ${filename}\n`, { mode: 0o600 });

  const prunedFiles = await pruneOldBackups(resolvedDir, retentionDays);
  return {
    filename,
    filePath,
    checksumSha256,
    bytes: compressed.length,
    tableCounts,
    prunedFiles,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = getEnv();
  const pool = getPool();
  createDatabaseBackup({
    pool,
    backupDir: env.monitoring.backupDir,
    retentionDays: env.monitoring.backupRetentionDays,
  })
    .then(async (res) => {
      console.log(
        `[backup] created ${res.filename} (${res.bytes} bytes, sha256=${res.checksumSha256.slice(0, 12)}...)`
      );
      await closePool();
    })
    .catch(async (err) => {
      console.error('[backup] failed:', err.message);
      await closePool();
      process.exit(1);
    });
}
