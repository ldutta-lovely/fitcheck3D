import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
  'hex'
);

function signBody(bodyString, secret) {
  return `sha256=${crypto.createHmac('sha256', secret).update(bodyString, 'utf8').digest('hex')}`;
}

test('Migration 004 defines webhook columns and provider job index', async () => {
  const sql = await fs.readFile(new URL('../migrations/004_v1_1_webhooks.sql', import.meta.url), 'utf8');
  assert.match(sql, /usage_key TEXT/i);
  assert.match(sql, /reserved_cost_inr/i);
  assert.match(sql, /webhook_received_at TIMESTAMPTZ/i);
  assert.match(sql, /idx_tryon_jobs_provider_job_id/i);
});

test('Day 32 (v1.1): VTON webhook verifies HMAC signature, persists validated output, enforces idempotency, and refunds on failure', async () => {
  const webhookSecret = 'super-secret-webhook-signing-key-32ch';
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'live-fashn-test-key',
    TRYON_WEBHOOK_SECRET: webhookSecret,
    TRYON_COST_PER_RUN_INR: '6.5',
    CDN_ASSET_BASE_URL: 'https://cdn.fitcheck3d.app',
  });

  const mockFetch = async (url) => {
    if (String(url).startsWith('https://cdn.provider.example/out-ok.png')) {
      return new Response(VALID_PNG_BYTES, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    }
    return new Response('not found', { status: 404 });
  };

  const serverApp = createApp({ store, env, fetchImpl: mockFetch });
  const server = serverApp.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Seed an active processing job + reserved quota
    const usageKey = 'user:11111111-1111-4111-8111-111111111111';
    await store.consumeTryonQuota({ usageKey, dailyLimit: 5, costInr: 6.5, dailySpendCapInr: 500 });
    await store.createTryonJob({
      userId: '11111111-1111-4111-8111-111111111111',
      provider: 'fashn',
      providerJobId: 'fashn_job_101',
      status: 'processing',
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: 'https://www.myntra.com/tops/test/101/buy',
      cacheKey: 'cache_key_webhook_101',
      reservedCostInr: 6.5,
      usageKey,
    });

    // 1. Rejects missing/invalid HMAC signature
    const okPayloadStr = JSON.stringify({
      id: 'fashn_job_101',
      status: 'completed',
      output: ['https://cdn.provider.example/out-ok.png'],
    });
    const unauthRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': 'sha256=' + 'a'.repeat(64),
      },
      body: okPayloadStr,
    });
    assert.equal(unauthRes.status, 401);

    // 2. Rejects unsupported provider cleanly
    const badProvRes = await fetch(`${baseUrl}/api/tryon/webhook/unknownprovider`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signBody(okPayloadStr, webhookSecret),
      },
      body: okPayloadStr,
    });
    assert.equal(badProvRes.status, 400);

    // 3. Valid completion webhook downloads asset safely, stores CDN asset, updates cache, and omits internal usageKey
    const goodRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signBody(okPayloadStr, webhookSecret),
      },
      body: okPayloadStr,
    });
    assert.equal(goodRes.status, 200);
    const goodBody = await goodRes.json();
    assert.equal(goodBody.received, true);
    assert.equal(goodBody.idempotent, false);
    assert.equal(goodBody.job.status, 'completed');
    assert.equal(goodBody.job.costInr, 6.5);
    assert.ok(goodBody.job.resultImageUrl.startsWith('https://cdn.fitcheck3d.app/api/tryon/assets/'));

    // Providers endpoint exposes webhookConfigured boolean safely without leaking secret
    const provRes = await fetch(`${baseUrl}/api/tryon/providers`);
    assert.equal(provRes.status, 200);
    const provBody = await provRes.json();
    assert.equal(provBody.webhookConfigured, true);
    assert.equal(JSON.stringify(provBody).includes(webhookSecret), false);
    assert.equal(goodBody.job.usageKey, undefined);
    assert.equal(goodBody.job.reservedCostInr, undefined);
    assert.ok(goodBody.job.webhookReceivedAt);

    // Warm cache entry populated
    const cached = await store.getTryonCache('cache_key_webhook_101');
    assert.ok(cached);
    assert.equal(cached.storageKey, goodBody.job.storageKey);

    // 4. Duplicate delivery is idempotent
    const replayRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tryon-Signature': crypto.createHmac('sha256', webhookSecret).update(okPayloadStr, 'utf8').digest('hex'),
      },
      body: okPayloadStr,
    });
    assert.equal(replayRes.status, 200);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.idempotent, true);

    // 5. SSRF-blocked remote output URL fails safely & refunds quota
    await store.consumeTryonQuota({ usageKey, dailyLimit: 5, costInr: 6.5, dailySpendCapInr: 500 });
    await store.createTryonJob({
      userId: '11111111-1111-4111-8111-111111111111',
      provider: 'fashn',
      providerJobId: 'fashn_job_ssrf',
      status: 'processing',
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: 'https://www.myntra.com/tops/test/102/buy',
      reservedCostInr: 6.5,
      usageKey,
    });
    const ssrfBody = JSON.stringify({
      id: 'fashn_job_ssrf',
      status: 'completed',
      output: ['http://127.0.0.1:8080/internal-secret.png'],
    });
    const ssrfRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signBody(ssrfBody, webhookSecret),
      },
      body: ssrfBody,
    });
    assert.equal(ssrfRes.status, 422);
    const usageAfterSsrf = await store.getTryonUsage(usageKey);
    assert.equal(usageAfterSsrf.requestCount, 1);

    // 6. Failure webhook marks job failed and refunds quota once (and duplicate failure does not double-refund)
    await store.consumeTryonQuota({ usageKey, dailyLimit: 5, costInr: 6.5, dailySpendCapInr: 500 });
    await store.createTryonJob({
      userId: '11111111-1111-4111-8111-111111111111',
      provider: 'fashn',
      providerJobId: 'fashn_job_fail',
      status: 'processing',
      gender: 'male',
      bodyBand: 'balanced',
      slot: 'bottom',
      productUrl: 'https://www.amazon.in/dp/B0TESTFAIL',
      reservedCostInr: 6.5,
      usageKey,
    });
    const failStr = JSON.stringify({
      id: 'fashn_job_fail',
      status: 'failed',
      error: 'Garment pose occluded',
    });
    const failRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signBody(failStr, webhookSecret),
      },
      body: failStr,
    });
    assert.equal(failRes.status, 200);
    const failJson = await failRes.json();
    assert.equal(failJson.refunded, true);
    assert.equal(failJson.job.status, 'failed');

    const usageAfterFail = await store.getTryonUsage(usageKey);
    assert.equal(usageAfterFail.requestCount, 1);

    // Replay fail webhook -> idempotent, must NOT decrement usage below 1
    const failReplay = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signBody(failStr, webhookSecret),
      },
      body: failStr,
    });
    assert.equal(failReplay.status, 200);
    assert.equal((await store.getTryonUsage(usageKey)).requestCount, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Day 32 (v1.1): Webhook endpoint returns 503 SERVICE_UNAVAILABLE when TRYON_WEBHOOK_SECRET is unset', async () => {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'abc', status: 'completed' }),
    });
    assert.equal(res.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
