import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function withServer(fn) {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', AUTH_SECRET: 'test-secret-key-for-unit-tests-1234' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl, store);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function jsonReq(baseUrl, route, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data, headers: res.headers };
}

test('SQL migration 001 defines all 6 required Day 2 tables', async () => {
  const sql = await fs.readFile(path.resolve(__dirname, '../migrations/001_initial_schema.sql'), 'utf8');
  for (const table of [
    'users',
    'body_profiles',
    'saved_looks',
    'brand_size_charts',
    'catalog_items',
    'affiliate_clicks',
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, 'i'));
  }
});

test('Auth register, duplicate email rejection, login, and /me protection', async () => {
  await withServer(async (baseUrl) => {
    const reg = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Riya Sharma', email: 'Riya@Example.com', password: 'strongpass123' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.email, 'riya@example.com');
    assert.equal(reg.data.user.passwordHash, undefined);

    const dup = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Riya 2', email: 'riya@example.com', password: 'strongpass123' },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.code, 'EMAIL_EXISTS');

    const badLogin = await jsonReq(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'riya@example.com', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await jsonReq(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'riya@example.com', password: 'strongpass123' },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);

    const unauthMe = await jsonReq(baseUrl, '/api/auth/me');
    assert.equal(unauthMe.status, 401);

    const me = await jsonReq(baseUrl, '/api/auth/me', { token: goodLogin.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, 'riya@example.com');
  });
});

test('Body Profiles CRUD, validation bounds, default switching, and IDOR ownership isolation', async () => {
  await withServer(async (baseUrl) => {
    const userA = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'usera@example.com', password: 'password123' },
    });
    const userB = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'User B', email: 'userb@example.com', password: 'password123' },
    });

    const invalid = await jsonReq(baseUrl, '/api/profiles', {
      method: 'POST',
      token: userA.data.token,
      body: { gender: 'female', heightCm: 99, weightKg: 62 },
    });
    assert.equal(invalid.status, 400);

    const p1 = await jsonReq(baseUrl, '/api/profiles', {
      method: 'POST',
      token: userA.data.token,
      body: {
        label: 'Everyday',
        gender: 'female',
        heightCm: 160,
        weightKg: 62,
        shape: 'balanced',
        skinToneId: 'wheatish',
        fitPref: 'regular',
        customMeasurements: { chest: 92, waist: 74, hip: 98 },
        isDefault: true,
      },
    });
    assert.equal(p1.status, 201);
    assert.equal(p1.data.profile.isDefault, true);

    const p2 = await jsonReq(baseUrl, '/api/profiles', {
      method: 'POST',
      token: userA.data.token,
      body: {
        label: 'Festive',
        gender: 'female',
        heightCm: 160,
        weightKg: 62,
        shape: 'pear',
        skinToneId: 'wheatish',
        fitPref: 'relaxed',
        isDefault: true,
      },
    });
    assert.equal(p2.status, 201);

    const listA = await jsonReq(baseUrl, '/api/profiles', { token: userA.data.token });
    assert.equal(listA.status, 200);
    assert.equal(listA.data.profiles.length, 2);
    assert.equal(listA.data.profiles[0].id, p2.data.profile.id);
    assert.equal(listA.data.profiles[1].isDefault, false);

    // User B must not read or modify User A's profile (IDOR check)
    const idorRead = await jsonReq(baseUrl, `/api/profiles/${p1.data.profile.id}`, {
      token: userB.data.token,
    });
    assert.equal(idorRead.status, 404);

    const upd = await jsonReq(baseUrl, `/api/profiles/${p1.data.profile.id}`, {
      method: 'PUT',
      token: userA.data.token,
      body: { weightKg: 64.5, fitPref: 'oversized' },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.profile.weightKg, 64.5);
    assert.equal(upd.data.profile.fitPref, 'oversized');

    const del = await jsonReq(baseUrl, `/api/profiles/${p1.data.profile.id}`, {
      method: 'DELETE',
      token: userA.data.token,
    });
    assert.equal(del.status, 200);
    assert.equal(del.data.deleted, true);
  });
});

test('Saved Looks CRUD and profile ownership validation', async () => {
  await withServer(async (baseUrl) => {
    const userA = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Aarav', email: 'aarav@example.com', password: 'password123' },
    });
    const userB = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Vikram', email: 'vikram@example.com', password: 'password123' },
    });

    const pB = await jsonReq(baseUrl, '/api/profiles', {
      method: 'POST',
      token: userB.data.token,
      body: { gender: 'male', heightCm: 175, weightKg: 72 },
    });

    // Cannot link another user's profileId to a saved look
    const crossProfileLook = await jsonReq(baseUrl, '/api/looks', {
      method: 'POST',
      token: userA.data.token,
      body: {
        name: 'Office Look',
        gender: 'male',
        heightCm: 173,
        weightKg: 70,
        profileId: pB.data.profile.id,
      },
    });
    assert.equal(crossProfileLook.status, 404);

    const created = await jsonReq(baseUrl, '/api/looks', {
      method: 'POST',
      token: userA.data.token,
      body: {
        name: 'Casual Graphic Tee + Chinos',
        swatch: '#23262c',
        gender: 'male',
        heightCm: 173,
        weightKg: 70,
        shape: 'balanced',
        skinToneId: 'wheatish',
        fitPref: 'regular',
        activeOutfitMode: 'separates',
        topItem: {
          id: 'm-otee-1',
          title: 'Heavyweight Oversized Graphic Tee',
          platform: 'myntra',
          slot: 'top',
          style: 'oversized_tee',
          color: '#23262c',
          price: 799,
          url: 'https://www.myntra.com/tshirts/snitch-oversized-graphic-tee',
        },
      },
    });
    assert.equal(created.status, 201);

    const list = await jsonReq(baseUrl, '/api/looks', { token: userA.data.token });
    assert.equal(list.status, 200);
    assert.equal(list.data.looks.length, 1);

    const del = await jsonReq(baseUrl, `/api/looks/${created.data.look.id}`, {
      method: 'DELETE',
      token: userA.data.token,
    });
    assert.equal(del.status, 200);
  });
});

test('Click tracking records subId/commission, rejects unsafe URLs, and aggregates /api/stats', async () => {
  await withServer(async (baseUrl) => {
    const badUrl = await jsonReq(baseUrl, '/api/clicks', {
      method: 'POST',
      body: {
        title: 'Bad Link',
        platform: 'myntra',
        priceInr: 899,
        targetUrl: 'javascript:alert(1)',
      },
    });
    assert.equal(badUrl.status, 400);

    const credUrl = await jsonReq(baseUrl, '/api/clicks', {
      method: 'POST',
      body: {
        title: 'Cred Link',
        platform: 'amazon',
        priceInr: 500,
        targetUrl: 'https://user:pass@www.amazon.in/dp/B0DEMO',
      },
    });
    assert.equal(credUrl.status, 400);

    const c1 = await jsonReq(baseUrl, '/api/clicks', {
      method: 'POST',
      body: {
        title: 'Jaipur Block-Print Cotton Kurta',
        platform: 'myntra',
        priceInr: 899,
        commissionRate: 8.5,
        recommendedSize: 'M',
        targetUrl: 'https://linksredirect.com/?pid=FITCHECK_PID&url=https%3A%2F%2Fwww.myntra.com%2Fkurtas',
        itemRef: 'w-kurta-1',
      },
    });
    assert.equal(c1.status, 201);
    assert.ok(c1.data.click.subId.startsWith('fc_'));
    assert.equal(c1.data.click.estCommissionInr, 76.42);

    const c2 = await jsonReq(baseUrl, '/api/clicks', {
      method: 'POST',
      body: {
        title: 'Ivory Flared Linen Palazzo',
        platform: 'meesho',
        priceInr: 499,
        recommendedSize: 'L',
        targetUrl: 'https://www.meesho.com/ivory-flared-linen-palazzo/p/demo05',
      },
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.data.click.commissionRate, 11);

    const stats = await jsonReq(baseUrl, '/api/stats?days=30&limit=10');
    assert.equal(stats.status, 200);
    assert.equal(stats.data.totalClicks, 2);
    assert.equal(stats.data.totalGrossInr, 1398);
    assert.equal(stats.data.byPlatform.length, 2);
    assert.equal(stats.data.recentClicks.length, 2);

    const filtered = await jsonReq(baseUrl, '/api/stats?platform=myntra');
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.totalClicks, 1);
  });
});

test('Malformed JSON returns 400 INVALID_JSON instead of 500', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'INVALID_JSON');
  });
});

test('SSRF private hosts, array bodies, cross-field gender/shape rules, and pagination are enforced', async () => {
  await withServer(async (baseUrl) => {
    const arrayBody = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: ['not-an-object'],
    });
    assert.equal(arrayBody.status, 400);

    const ssrfClick = await jsonReq(baseUrl, '/api/clicks', {
      method: 'POST',
      body: {
        title: 'Internal SSRF Test',
        platform: 'other',
        priceInr: 100,
        targetUrl: 'http://169.254.169.254/latest/meta-data/',
      },
    });
    assert.equal(ssrfClick.status, 400);

    const reg = await jsonReq(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Meera', email: 'meera@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const prof = await jsonReq(baseUrl, '/api/profiles', {
      method: 'POST',
      token,
      body: { gender: 'female', heightCm: 162, weightKg: 58, shape: 'balanced' },
    });
    assert.equal(prof.status, 201);

    // Partial PUT trying to set male-only 'broad' shape on a female profile must fail
    const badShapePut = await jsonReq(baseUrl, `/api/profiles/${prof.data.profile.id}`, {
      method: 'PUT',
      token,
      body: { shape: 'broad' },
    });
    assert.equal(badShapePut.status, 400);

    // Create 2 looks and test pagination
    await jsonReq(baseUrl, '/api/looks', {
      method: 'POST',
      token,
      body: { name: 'Look 1', gender: 'female', heightCm: 162, weightKg: 58 },
    });
    await jsonReq(baseUrl, '/api/looks', {
      method: 'POST',
      token,
      body: { name: 'Look 2', gender: 'female', heightCm: 162, weightKg: 58 },
    });
    const page = await jsonReq(baseUrl, '/api/looks?limit=1&offset=1', { token });
    assert.equal(page.status, 200);
    assert.equal(page.data.looks.length, 1);
    assert.equal(page.data.total, 2);

    // Male look with dress mode must fail
    const badLook = await jsonReq(baseUrl, '/api/looks', {
      method: 'POST',
      token,
      body: { name: 'Bad', gender: 'male', heightCm: 175, weightKg: 72, activeOutfitMode: 'dress' },
    });
    assert.equal(badLook.status, 400);
  });
});

test('Rate limiter enforces 429 RATE_LIMITED when threshold exceeded', async () => {
  const { createRateLimiter } = await import('../src/middleware/rateLimit.js');
  const express = (await import('express')).default;
  const app = express();
  app.use(createRateLimiter({ windowMs: 60_000, max: 2, enabled: true }));
  app.get('/ping', (_req, res) => res.json({ ok: true }));

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const r1 = await fetch(`${baseUrl}/ping`);
    const r2 = await fetch(`${baseUrl}/ping`);
    const r3 = await fetch(`${baseUrl}/ping`);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    const body = await r3.json();
    assert.equal(body.code, 'RATE_LIMITED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
