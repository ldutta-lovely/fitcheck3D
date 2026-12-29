import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { verifyToken } from '../src/utils/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Day 24 Security: Production lock-down rejects wildcard CORS, weak secrets, and weak partner keys', () => {
  assert.throws(
    () =>
      getEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'weak',
        CORS_ORIGIN: 'https://fitcheck3d.app',
      }),
    /AUTH_SECRET/i
  );

  assert.throws(
    () =>
      getEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'super-strong-production-secret-32chars!',
        CORS_ORIGIN: '*',
      }),
    /CORS_ORIGIN/i
  );

  assert.throws(
    () =>
      getEnv({
        NODE_ENV: 'production',
        AUTH_SECRET: 'super-strong-production-secret-32chars!',
        CORS_ORIGIN: 'https://fitcheck3d.app',
        PARTNER_CONSOLE_KEY: 'short-key',
      }),
    /PARTNER_CONSOLE_KEY/i
  );

  const validProd = getEnv({
    NODE_ENV: 'production',
    AUTH_SECRET: 'super-strong-production-secret-32chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
    PARTNER_CONSOLE_KEY: 'partner-console-prod-secret-24+',
  });
  assert.equal(validProd.nodeEnv, 'production');
});

test('Day 24 Security: pgStore parameterizes all queries without raw SQL string interpolation of user input', async () => {
  const pgSource = await fs.readFile(path.resolve(__dirname, '../src/db/pgStore.js'), 'utf8');
  // Never interpolate JS expressions inside SQL single-quoted string literals or direct req/data/query objects
  assert.equal(/'\$\{/.test(pgSource), false);
  assert.equal(/\$\{(?:req|data|body|query)\./.test(pgSource), false);
  assert.equal(/\$\{params\.(?!length\b)/.test(pgSource), false);
});

test('Day 24 Security: Null-byte injection, alg=none JWTs, SQLi-like inputs, non-standard ports, and prod DB errors are hardened', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'production',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'super-strong-production-secret-32chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
    TRYON_PROVIDER: 'mock',
  });
  const app = createApp({
    store,
    env,
    enableRateLimit: false,
    lookupFn: async (host) =>
      host.includes('rebind')
        ? [{ address: '127.0.0.1', family: 4 }]
        : [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async () => ({ ok: true, status: 200, headers: new Map(), text: async () => '<html></html>' }),
    dbHealthCheck: async () => ({
      ok: false,
      status: 'disconnected',
      error: 'password authentication failed for user "postgres" at 10.0.0.5:5432',
    }),
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Production /api/health masks internal DB error string
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.database.error, 'Database connectivity check failed');
    assert.equal(JSON.stringify(health).includes('10.0.0.5'), false);

    // 2. Null bytes in query or JSON body are blocked cleanly with 400
    const nullQuery = await fetch(`${baseUrl}/api/catalog?q=kurta%00`);
    assert.equal(nullQuery.status, 400);
    const nullBody = await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Kurta\u0000', platform: 'myntra', targetUrl: 'https://www.myntra.com/p/1' }),
    });
    assert.equal(nullBody.status, 400);

    // 3. Reject alg=none forged JWTs cleanly
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: '00000000-0000-4000-8000-000000000001', role: 'admin', exp: 9999999999 })
    ).toString('base64url');
    assert.equal(verifyToken(`${algNoneHeader}.${forgedPayload}.`, env.authSecret), null);

    // 4. Registration cannot escalate privileges via role field
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: "Robert'); DROP TABLE users;--",
        email: 'sec-audit@example.com',
        password: 'StrongPassword123!',
        role: 'partner',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.user.role, 'user');

    // 5. Non-standard ports blocked on /api/parse-url and /api/clicks
    const badParsePort = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.myntra.com:6379/kurtas/anouk/1/buy' }),
    });
    assert.equal(badParsePort.status, 422);

    const badClickPort = await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Test',
        platform: 'myntra',
        priceInr: 500,
        targetUrl: 'https://www.myntra.com:8080/kurtas/1',
      }),
    });
    assert.equal(badClickPort.status, 400);

    // 6. CORS denies unlisted origins when locked down in production
    const corsRes = await fetch(`${baseUrl}/api/v1`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(corsRes.headers.get('access-control-allow-origin'), null);

    // 7. Oversized >256kb JSON payload cleanly returns 413 PAYLOAD_TOO_LARGE
    const bigRes = await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'X'.repeat(300 * 1024), platform: 'myntra', targetUrl: 'https://www.myntra.com/p/1' }),
    });
    assert.equal(bigRes.status, 413);
    assert.equal((await bigRes.json()).code, 'PAYLOAD_TOO_LARGE');

    // 8. Non-secret leak check across public discovery routes
    const v1Text = await (await fetch(`${baseUrl}/api/v1`)).text();
    assert.equal(v1Text.includes(env.authSecret), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
