import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { getEnv } from '../config/env.js';
import { closePool, getPool } from './pool.js';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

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

/**
 * Verifies a compressed backup archive against its `.sha256` manifest (constant-time)
 * and confirms gunzip integrity, JSON schema, and per-table row counts.
 */
export async function verifyBackupArchive(filePath) {
  if (!filePath || typeof filePath !== 'string' || !BACKUP_FILE_RE.test(path.basename(filePath))) {
    return { ok: false, reason: 'INVALID_ARCHIVE_PATH' };
  }

  const resolvedPath = path.resolve(filePath);
  let compressed;
  try {
    compressed = await fs.readFile(resolvedPath);
  } catch {
    return { ok: false, reason: 'ARCHIVE_NOT_FOUND' };
  }

  let shaRaw;
  try {
    shaRaw = await fs.readFile(`${resolvedPath}.sha256`, 'utf8');
  } catch {
    return { ok: false, reason: 'CHECKSUM_FILE_MISSING' };
  }

  const hexMatch = shaRaw.trim().match(/^([0-9a-f]{64})\b/i);
  if (!hexMatch) {
    return { ok: false, reason: 'CHECKSUM_FORMAT_INVALID' };
  }
  const expectedChecksumSha256 = hexMatch[1].toLowerCase();
  const actualChecksumSha256 = crypto.createHash('sha256').update(compressed).digest('hex');

  const expectedBuf = Buffer.from(expectedChecksumSha256, 'hex');
  const actualBuf = Buffer.from(actualChecksumSha256, 'hex');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return {
      ok: false,
      reason: 'CHECKSUM_MISMATCH',
      expectedChecksumSha256,
      actualChecksumSha256,
    };
  }

  let parsed;
  try {
    const rawJson = (await gunzipAsync(compressed)).toString('utf8');
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, reason: 'CORRUPT_ARCHIVE' };
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.service !== 'fitcheck-3d-backend' ||
    !parsed.tables ||
    typeof parsed.tables !== 'object' ||
    !parsed.tableCounts ||
    typeof parsed.tableCounts !== 'object'
  ) {
    return { ok: false, reason: 'INVALID_BACKUP_MANIFEST' };
  }

  for (const tbl of BACKUP_TABLES) {
    if (!Array.isArray(parsed.tables[tbl]) || Number(parsed.tableCounts[tbl]) !== parsed.tables[tbl].length) {
      return { ok: false, reason: 'TABLE_COUNT_MISMATCH', table: tbl };
    }
  }

  return {
    ok: true,
    filename: path.basename(resolvedPath),
    filePath: resolvedPath,
    checksumSha256: actualChecksumSha256,
    bytes: compressed.length,
    createdAt: parsed.createdAt || null,
    tableCounts: parsed.tableCounts,
  };
}

/**
 * Lists backup archives in `backupDir` sorted newest first without exposing raw server filesystem paths.
 */
export async function listBackupArchives(backupDir = './backups') {
  const resolvedDir = path.resolve(backupDir);
  let entries = [];
  try {
    entries = await fs.readdir(resolvedDir);
  } catch {
    return { count: 0, archives: [] };
  }

  const archives = [];
  for (const name of entries) {
    if (!BACKUP_FILE_RE.test(name)) continue;
    const fullPath = path.join(resolvedDir, name);
    if (!fullPath.startsWith(resolvedDir + path.sep)) continue;
    const stat = await fs.stat(fullPath).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    const hasChecksumFile = await fs
      .access(`${fullPath}.sha256`)
      .then(() => true)
      .catch(() => false);
    archives.push({
      filename: name,
      bytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      hasChecksumFile,
      mtimeMs: stat.mtimeMs,
    });
  }

  archives.sort((a, b) => b.mtimeMs - a.mtimeMs || b.filename.localeCompare(a.filename));
  return {
    count: archives.length,
    archives: archives.map(({ mtimeMs: _m, ...item }) => item),
  };
}

/**
 * Schedules periodic database backups with overlap prevention, post-write verification, and graceful shutdown.
 */
export function createBackupScheduler({
  backupFn,
  verifyFn = verifyBackupArchive,
  intervalMs = 0,
  monitor = null,
  logger = console,
} = {}) {
  const normalizedIntervalMs =
    Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0
      ? Math.floor(Number(intervalMs))
      : 0;

  let timer = null;
  const state = {
    enabled: normalizedIntervalMs > 0,
    active: false,
    intervalMs: normalizedIntervalMs,
    running: false,
    totalRuns: 0,
    totalFailures: 0,
    lastRunAt: null,
    lastSuccessAt: null,
    nextRunAt: null,
    lastStatus: 'idle',
    lastError: null,
    lastBackup: null,
  };

  function getStatus() {
    return {
      ...state,
      lastBackup: state.lastBackup ? { ...state.lastBackup } : null,
    };
  }

  async function triggerRun({ reason = 'manual' } = {}) {
    if (typeof backupFn !== 'function') {
      return {
        ok: false,
        skipped: false,
        code: 'SERVICE_UNAVAILABLE',
        error: 'Backup provider is not configured',
        status: getStatus(),
      };
    }
    if (state.running) {
      return {
        ok: false,
        skipped: true,
        code: 'BACKUP_IN_PROGRESS',
        error: 'A backup job is already running',
        status: getStatus(),
      };
    }

    state.running = true;
    state.totalRuns += 1;
    state.lastRunAt = new Date().toISOString();
    state.lastStatus = 'running';

    try {
      const backupRes = await backupFn();
      let verified = null;
      if (typeof verifyFn === 'function' && backupRes?.filePath) {
        const check = await verifyFn(backupRes.filePath);
        if (!check.ok) {
          throw new Error(`Backup archive integrity check failed: ${check.reason}`);
        }
        verified = true;
      }

      state.lastSuccessAt = new Date().toISOString();
      state.lastStatus = 'ok';
      state.lastError = null;
      state.lastBackup = {
        filename: backupRes.filename,
        bytes: backupRes.bytes,
        checksumSha256: backupRes.checksumSha256,
        tableCounts: backupRes.tableCounts,
        prunedCount: Array.isArray(backupRes.prunedFiles) ? backupRes.prunedFiles.length : 0,
        verified: verified === true,
      };

      return {
        ok: true,
        skipped: false,
        triggerReason: reason,
        backup: { ...state.lastBackup },
        status: getStatus(),
      };
    } catch (err) {
      state.totalFailures += 1;
      state.lastStatus = 'error';
      state.lastError = err?.message || 'Backup run failed';
      monitor?.captureError?.(err, { tags: { component: 'backup_scheduler', reason } });
      logger?.error?.(`[backup-scheduler] run failed (${reason}): ${state.lastError}`);
      return {
        ok: false,
        skipped: false,
        code: 'BACKUP_FAILED',
        error: state.lastError,
        status: getStatus(),
      };
    } finally {
      state.running = false;
      state.nextRunAt = timer ? new Date(Date.now() + normalizedIntervalMs).toISOString() : null;
    }
  }

  function start() {
    if (timer || normalizedIntervalMs <= 0) return false;
    state.active = true;
    state.nextRunAt = new Date(Date.now() + normalizedIntervalMs).toISOString();
    timer = setInterval(() => {
      void triggerRun({ reason: 'scheduled' });
    }, normalizedIntervalMs);
    timer.unref?.();
    return true;
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    state.active = false;
    state.nextRunAt = null;
  }

  return {
    start,
    stop,
    triggerRun,
    getStatus,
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
