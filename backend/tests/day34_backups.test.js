import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import {
  createBackupScheduler,
  createDatabaseBackup,
  listBackupArchives,
  verifyBackupArchive,
} from '../src/db/backup.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Day 34 (v1.1): verifyBackupArchive passes valid snapshots and rejects tampered checksums or missing files', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fitcheck-backup-verify-'));
  try {
    const snap = await createDatabaseBackup({
      backupDir: tempDir,
      retentionDays: 14,
      snapshotProvider: async () => ({
        users: [{ id: 'u1', email: 'a@example.com' }],
        catalog_items: [{ id: 'c1' }, { id: 'c2' }],
      }),
    });

    const okCheck = await verifyBackupArchive(snap.filePath);
    assert.equal(okCheck.ok, true);
    assert.equal(okCheck.checksumSha256, snap.checksumSha256);
    assert.equal(okCheck.tableCounts.users, 1);
    assert.equal(okCheck.tableCounts.catalog_items, 2);

    const listed = await listBackupArchives(tempDir);
    assert.equal(listed.count, 1);
    assert.equal(listed.archives[0].filename, snap.filename);
    assert.equal(listed.archives[0].hasChecksumFile, true);
    assert.equal(listed.archives[0].filePath, undefined);

    // Tamper archive byte -> constant-time checksum check catches corruption
    const raw = await fs.readFile(snap.filePath);
    raw[raw.length - 1] = raw[raw.length - 1] ^ 0xff;
    await fs.writeFile(snap.filePath, raw);
    const badCheck = await verifyBackupArchive(snap.filePath);
    assert.equal(badCheck.ok, false);
    assert.equal(badCheck.reason, 'CHECKSUM_MISMATCH');

    // Missing checksum file
    await fs.unlink(`${snap.filePath}.sha256`);
    const missingSha = await verifyBackupArchive(snap.filePath);
    assert.equal(missingSha.ok, false);
    assert.equal(missingSha.reason, 'CHECKSUM_FILE_MISSING');
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('Day 34 (v1.1): Backup scheduler prevents overlapping runs and Partner endpoints enforce auth & expose status', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fitcheck-backup-sched-'));
  const partnerKey = 'partner-console-secret-key-24plus-chars';
  let releasePending;
  const pendingGate = new Promise((r) => {
    releasePending = r;
  });

  let callCount = 0;
  const scheduler = createBackupScheduler({
    intervalMs: 60_000,
    backupFn: async () => {
      callCount += 1;
      if (callCount === 1) {
        await pendingGate;
      }
      return createDatabaseBackup({
        backupDir: tempDir,
        retentionDays: 14,
        snapshotProvider: async () => ({ users: [{ id: `u-${callCount}` }] }),
      });
    },
  });

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    PARTNER_CONSOLE_KEY: partnerKey,
    BACKUP_DIR: tempDir,
    BACKUP_SCHEDULE_INTERVAL_MS: '60000',
  });
  const app = createApp({ store, env, backupScheduler: scheduler });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Partner endpoints reject missing key
    const unauth = await fetch(`${baseUrl}/api/partner/backups`);
    assert.equal(unauth.status, 401);

    // 2. Overlap guard: start first run in background, second concurrent POST returns 409 BACKUP_IN_PROGRESS
    const firstReq = fetch(`${baseUrl}/api/partner/backups/run`, {
      method: 'POST',
      headers: { 'X-Partner-Key': partnerKey },
    });
    await new Promise((r) => setTimeout(r, 25));

    const secondReq = await fetch(`${baseUrl}/api/partner/backups/run`, {
      method: 'POST',
      headers: { 'X-Partner-Key': partnerKey },
    });
    assert.equal(secondReq.status, 409);

    releasePending();
    const firstRes = await firstReq;
    assert.equal(firstRes.status, 200);
    const firstBody = await firstRes.json();
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.backup.verified, true);
    assert.equal(firstBody.status.totalRuns, 1);
    assert.equal(firstBody.status.totalFailures, 0);

    // 3. GET /api/partner/backups shows created archive and scheduler state without raw host path
    const listRes = await fetch(`${baseUrl}/api/partner/backups`, {
      headers: { 'X-Partner-Key': partnerKey },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.count, 1);
    assert.equal(listBody.scheduler.lastStatus, 'ok');
    assert.equal(listBody.archives[0].filename, firstBody.backup.filename);
    assert.equal(JSON.stringify(listBody).includes(tempDir), false);

    // 4. Failed verification records error cleanly on scheduler & reports 500
    const badSched = createBackupScheduler({
      intervalMs: 0,
      backupFn: async () => ({
        filename: 'fitcheck-backup-fake.json.gz',
        filePath: path.join(tempDir, 'fitcheck-backup-fake.json.gz'),
      }),
      verifyFn: async () => ({ ok: false, reason: 'CHECKSUM_MISMATCH' }),
    });
    const badRun = await badSched.triggerRun({ reason: 'test' });
    assert.equal(badRun.ok, false);
    assert.equal(badRun.status.totalFailures, 1);
    assert.equal(badRun.status.lastStatus, 'error');
  } finally {
    scheduler.stop();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
