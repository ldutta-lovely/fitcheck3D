import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createDatabaseBackup } from '../src/db/backup.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { createMonitor, parseSentryDsn } from '../src/services/monitoring.js';

const gunzipAsync = promisify(gunzip);

test('Day 27 Monitoring: Sentry DSN parser, latency alerts, readiness probe, and error telemetry work cleanly', async () => {
  // Invalid/unsafe DSNs rejected
  assert.equal(parseSentryDsn('http://key@sentry.example.com/1').ok, false);
  assert.equal(parseSentryDsn('https://key@127.0.0.1/1').ok, false);
  assert.equal(parseSentryDsn('not-a-url').ok, false);

  const validDsn = parseSentryDsn('https://pub12345@o123.ingest.sentry.io/42');
  assert.equal(validDsn.ok, true);
  assert.equal(validDsn.storeUrl, 'https://o123.ingest.sentry.io/api/42/store/');

  const sentryRequests = [];
  const fetchImpl = async (url, opts) => {
    sentryRequests.push({ url: String(url), opts });
    return { ok: true, status: 200 };
  };

  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    SENTRY_DSN: 'https://pub12345@o123.ingest.sentry.io/42',
    ALERT_LATENCY_MS: '50',
    ALERT_WEBHOOK_URL: 'https://hooks.slack.com/services/T000/B000/XXXX',
    PARTNER_CONSOLE_KEY: 'monitor-partner-secret-24+',
  });

  // Failing store triggers 500 -> captures Sentry + alert
  const baseStore = createMemoryStore();
  const flakyStore = {
    ...baseStore,
    findProfileById: async () => {
      throw new Error('Synthetic DB read failure');
    },
  };
  const monitor = createMonitor({ env, fetchImpl });
  const app = createApp({ store: flakyStore, env, fetchImpl, monitor });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.match(healthRes.headers.get('x-response-time'), /ms$/);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.monitoring.sentryConfigured, true);

    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyRes.status, 200);
    assert.equal((await readyRes.json()).ready, true);

    // Record an artificial slow request against threshold=50ms
    monitor.recordRequest({ method: 'GET', path: '/api/catalog', statusCode: 200, durationMs: 120 });

    // Force a 500 error in profile fetch via valid user token
    const reg = await (
      await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Mon User', email: 'mon@example.com', password: 'Password123!' }),
      })
    ).json();
    const errRes = await fetch(`${baseUrl}/api/profiles/00000000-0000-4000-8000-000000000001`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(errRes.status, 500);

    // Partner metrics exposes percentiles, slow requests, and 5xx alert safely
    assert.equal((await fetch(`${baseUrl}/api/partner/metrics`)).status, 401);
    const metricsRes = await fetch(`${baseUrl}/api/partner/metrics`, {
      headers: { 'X-Partner-Key': 'monitor-partner-secret-24+' },
    });
    assert.equal(metricsRes.status, 200);
    const metrics = await metricsRes.json();
    assert.equal(metrics.status, 'degraded');
    assert.equal(metrics.requests.errors5xx, 1);
    assert.ok(metrics.requests.slowRequests >= 1);
    assert.ok(metrics.latencyMs.p95 >= 0);
    assert.ok(sentryRequests.some((r) => r.url.includes('ingest.sentry.io/api/42/store/')));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  // Disconnected DB triggers 503 on readiness probe
  const downApp = createApp({
    store: baseStore,
    env,
    dbHealthCheck: async () => ({ ok: false, status: 'disconnected' }),
  });
  const downSrv = downApp.listen(0);
  await new Promise((resolve) => downSrv.once('listening', resolve));
  try {
    const notReady = await fetch(`http://127.0.0.1:${downSrv.address().port}/api/health/ready`);
    assert.equal(notReady.status, 503);
    assert.equal((await notReady.json()).ready, false);
  } finally {
    await new Promise((resolve) => downSrv.close(resolve));
  }
});

test('Day 27 Backups: createDatabaseBackup exports gzipped JSON snapshot with SHA-256 and prunes stale backups', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fitcheck-bak-'));
  try {
    // Seed an artificial stale backup older than 14 days
    const staleFile = path.join(tmpDir, 'fitcheck-backup-2020-01-01T00-00-00-000Z.json.gz');
    await fs.writeFile(staleFile, Buffer.from('old'));
    const past = new Date(Date.now() - 20 * 86400000);
    await fs.utimes(staleFile, past, past);

    const res = await createDatabaseBackup({
      backupDir: tmpDir,
      retentionDays: 14,
      snapshotProvider: async () => ({
        users: [{ id: 'u1', email: 'a@example.com' }],
        catalog_items: [{ id: 'c1', title: 'Kurta' }],
      }),
    });

    assert.equal(res.tableCounts.users, 1);
    assert.equal(res.tableCounts.catalog_items, 1);
    assert.ok(res.prunedFiles.includes('fitcheck-backup-2020-01-01T00-00-00-000Z.json.gz'));

    const gzBuf = await fs.readFile(res.filePath);
    const actualSha = crypto.createHash('sha256').update(gzBuf).digest('hex');
    assert.equal(res.checksumSha256, actualSha);

    const manifestText = await fs.readFile(`${res.filePath}.sha256`, 'utf8');
    assert.ok(manifestText.startsWith(actualSha));

    const jsonText = (await gunzipAsync(gzBuf)).toString('utf8');
    const parsed = JSON.parse(jsonText);
    assert.equal(parsed.tables.catalog_items[0].title, 'Kurta');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
