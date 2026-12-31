import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET / returns service metadata', async () => {
  const app = createApp({ env: getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' }) });
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.service, 'fitcheck-3d-backend');
    assert.equal(body.version, '1.1.0');
    assert.equal(body.roadmapDay, 35);
    assert.equal(body.status, 'ok');
  });
});

test('GET /api/health reports connected database when check passes', async () => {
  const app = createApp({
    env: getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' }),
    dbHealthCheck: async () => ({ ok: true, status: 'connected', latencyMs: 2 }),
  });
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database.ok, true);
    assert.equal(body.database.status, 'connected');
  });
});

test('GET /api/health handles disconnected database gracefully', async () => {
  const app = createApp({
    env: getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' }),
    dbHealthCheck: async () => ({ ok: false, status: 'disconnected', error: 'ECONNREFUSED' }),
  });
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database.ok, false);
    assert.equal(body.database.status, 'disconnected');
  });
});

test('GET /api/v1 returns locked endpoints index and unknown routes return 404 JSON', async () => {
  const app = createApp({
    env: getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', CORS_ORIGIN: 'http://localhost:5173' }),
  });
  await withServer(app, async (baseUrl) => {
    const v1Res = await fetch(`${baseUrl}/api/v1`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(v1Res.status, 200);
    assert.equal(v1Res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const v1Body = await v1Res.json();
    assert.equal(v1Body.version, 'v1.1');
    assert.equal(v1Body.status, 'v1.1-ready');
    assert.ok(Array.isArray(v1Body.endpoints.auth));
    assert.ok(Array.isArray(v1Body.endpoints.advisor));
    assert.ok(Array.isArray(v1Body.endpoints.currencies));
    assert.ok(Array.isArray(v1Body.endpoints.tryon));
    assert.ok(v1Body.endpoints.tryon.includes('POST /api/tryon/webhook/:provider'));
    assert.ok(Array.isArray(v1Body.endpoints.legal));
    assert.ok(Array.isArray(v1Body.endpoints.partner));
    assert.ok(v1Body.endpoints.partner.includes('GET /api/partner/metrics'));
    assert.ok(v1Body.endpoints.partner.includes('GET /api/partner/backups'));
    assert.ok(v1Body.endpoints.partner.includes('POST /api/partner/backups/run'));
    assert.ok(Array.isArray(v1Body.planned));

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundBody = await notFoundRes.json();
    assert.equal(notFoundBody.error, 'Not Found');
    assert.equal(notFoundBody.code, 'NOT_FOUND');
  });
});
