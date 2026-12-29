import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { runLaunchVerification } from '../src/services/launchVerify.js';
import { createMonitor } from '../src/services/monitoring.js';
import { runDeploymentPreflight } from '../src/services/preflight.js';

test('Day 30 Bugfixes: Monitoring scrubs secrets, throttles webhook bursts, and preflight validates storage & CDN URLs', async () => {
  const sentCalls = [];
  const fetchImpl = async (url, opts) => {
    sentCalls.push({ url: String(url), body: JSON.parse(opts.body) });
    return { ok: true, status: 200 };
  };
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    ALERT_LATENCY_MS: '50',
    ALERT_WEBHOOK_URL: 'https://hooks.slack.com/services/T1/B1/SECRET',
  });
  const monitor = createMonitor({ env, fetchImpl, alertCooldownMs: 60_000 });

  await monitor.reportError(
    new Error('Failed calling https://user:supersecret@api.example.com header Bearer jwt_secret_token'),
    { method: 'GET', path: '/api/profiles' }
  );
  const errSnap = monitor.getMetricsSnapshot();
  assert.equal(errSnap.recentAlerts[0].message.includes('supersecret'), false);
  assert.equal(errSnap.recentAlerts[0].message.includes('jwt_secret_token'), false);
  assert.ok(errSnap.recentAlerts[0].message.includes('[REDACTED]'));

  // 10 rapid slow requests trigger only ONE external webhook notification within cooldown window
  for (let i = 0; i < 10; i++) {
    monitor.recordRequest({ method: 'GET', path: '/api/catalog', statusCode: 200, durationMs: 200 });
  }
  const slowWebhooks = sentCalls.filter((c) => c.body.type === 'LATENCY_THRESHOLD_EXCEEDED');
  assert.equal(slowWebhooks.length, 1);

  // Preflight catches STORAGE_MODE=postgres in dev without DATABASE_URL & STORAGE_MODE=memory in production
  const badDevPg = runDeploymentPreflight({
    NODE_ENV: 'development',
    STORAGE_MODE: 'postgres',
    DATABASE_URL: '',
  });
  assert.equal(badDevPg.ready, false);
  assert.ok(badDevPg.blockers.some((b) => b.includes('DATABASE_URL')));

  const badProdMem = runDeploymentPreflight({
    NODE_ENV: 'production',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'super-strong-production-secret-32chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
  });
  assert.equal(badProdMem.ready, false);
  assert.ok(badProdMem.blockers.some((b) => b.includes('STORAGE_MODE=memory')));

  const invalidCdnWarn = runDeploymentPreflight({
    NODE_ENV: 'development',
    STORAGE_MODE: 'memory',
    CDN_ASSET_BASE_URL: 'http://127.0.0.1:8080/bad',
  });
  assert.ok(invalidCdnWarn.warnings.some((w) => w.includes('CDN_ASSET_BASE_URL')));
});

test('Day 30 Bugfixes: Launch verifier handles CDN_ASSET_BASE_URL, warm cache rewrites CDN host, and health sets no-store', async () => {
  const store = createMemoryStore();
  const partnerKey = 'd30-bugfix-partner-key-24+';
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    CDN_ASSET_BASE_URL: 'https://cdn.fitcheck3d.example',
    PARTNER_CONSOLE_KEY: partnerKey,
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Health & readiness prohibit proxy caching
    const hRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(hRes.headers.get('cache-control'), 'no-store');
    const rRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(rRes.headers.get('cache-control'), 'no-store');

    // 2. Launch verification passes even with external CDN_ASSET_BASE_URL enabled
    const report = await runLaunchVerification({
      baseUrl,
      partnerHeaders: { 'X-Partner-Key': partnerKey },
    });
    assert.equal(report.passed, true, `Failed: ${JSON.stringify(report.results)}`);

    // 3. Verify warm cache entry stored under old URL resolves dynamically with active cdnAssetBaseUrl + HEAD returns Content-Length
    const tryRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
      }),
    });
    assert.equal(tryRes.status, 200);
    const hitBody = await tryRes.json();
    assert.ok(hitBody.job.resultImageUrl.startsWith('https://cdn.fitcheck3d.example/api/tryon/assets/'));

    const headRes = await fetch(`${baseUrl}/api/tryon/assets/${hitBody.job.storageKey}`, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.ok(Number(headRes.headers.get('content-length')) > 0);
    assert.equal(headRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
