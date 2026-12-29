import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

async function pollUntilDone(baseUrl, pollUrl) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${baseUrl}${pollUrl}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    if (body.job.status === 'completed' || body.job.status === 'failed') {
      return body.job;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Polling timed out for ${pollUrl}`);
}

test('Day 20 QA: End-to-end Try-On flow, concurrent quota isolation, warm cache burst latency, and error recovery', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    TRYON_DAILY_ANON_QUOTA: '3',
    TRYON_DAILY_USER_QUOTA: '10',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. E2E studio reference -> quota -> tryon job -> asset fetch
    const providersRes = await fetch(`${baseUrl}/api/tryon/providers`);
    assert.equal(providersRes.status, 200);
    assert.equal((await providersRes.json()).ready, true);

    const refsRes = await fetch(`${baseUrl}/api/tryon/references?gender=female`);
    assert.equal(refsRes.status, 200);
    const refsBody = await refsRes.json();
    assert.equal(refsBody.count, 4);

    const previewRes = await fetch(`${baseUrl}${refsBody.references[1].previewUrl}`);
    assert.equal(previewRes.status, 200);
    assert.match(previewRes.headers.get('content-type'), /image\/svg\+xml/i);

    const t0 = Date.now();
    const firstTry = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/kurtis/libas/50001/buy',
      }),
    });
    assert.equal(firstTry.status, 202);
    assert.equal(firstTry.headers.get('x-cache'), 'MISS');
    const firstJob = await pollUntilDone(baseUrl, (await firstTry.json()).pollUrl);
    assert.equal(firstJob.status, 'completed');
    assert.ok(Date.now() - t0 < 2000, 'E2E mock try-on exceeded 2000ms SLA');

    const assetRes = await fetch(`${baseUrl}${firstJob.resultImageUrl}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');

    // 2. Concurrent warm-cache burst (15 parallel requests against already cached product)
    const burstStart = Date.now();
    const warmBurst = await Promise.all(
      Array.from({ length: 15 }, () =>
        fetch(`${baseUrl}/api/tryon`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gender: 'female',
            bodyBand: 'balanced',
            slot: 'top',
            productUrl: 'https://www.myntra.com/kurtis/libas/50001/buy',
          }),
        })
      )
    );
    assert.ok(warmBurst.every((r) => r.status === 200 && r.headers.get('x-cache') === 'HIT'));
    assert.ok(Date.now() - burstStart < 1500, 'Warm cache burst exceeded 1500ms latency SLA');

    // Quota used must still be 1 (only initial miss consumed quota)
    const qAfterWarm = await (await fetch(`${baseUrl}/api/tryon/quota`)).json();
    assert.equal(qAfterWarm.used, 1);
    assert.equal(qAfterWarm.remaining, 2);

    // 3. Concurrent quota race check: 15 simultaneous unique cache misses with 2 remaining quota -> exactly 2 accepted, 13 rejected (429)
    const missBurst = await Promise.all(
      Array.from({ length: 15 }, (_, idx) =>
        fetch(`${baseUrl}/api/tryon`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gender: 'female',
            bodyBand: 'balanced',
            slot: 'top',
            productUrl: `https://www.myntra.com/kurtis/libas/${60000 + idx}/buy`,
          }),
        })
      )
    );
    const accepted = [];
    const rejected = [];
    for (const r of missBurst) {
      if (r.status === 202) accepted.push(await r.json());
      else rejected.push(r.status);
    }
    assert.equal(accepted.length, 2);
    assert.equal(rejected.length, 13);
    assert.ok(rejected.every((code) => code === 429));

    for (const item of accepted) {
      const done = await pollUntilDone(baseUrl, item.pollUrl);
      assert.equal(done.status, 'completed');
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Day 20 QA: Provider network failure recovers cleanly without crashing server, and rate limiter spares GET polling', async () => {
  const failingFetch = async () => {
    throw new Error('ECONNRESET from upstream VTON cluster');
  };

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'test-key',
    TRYON_DAILY_ANON_QUOTA: '50',
  });
  const app = createApp({ store, env, fetchImpl: failingFetch, skipDnsCheck: true, enableRateLimit: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'male',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.flipkart.com/shirt/p/itm123',
      }),
    });
    assert.equal(createRes.status, 202);
    const { pollUrl } = await createRes.json();

    // Poll >30 times on GET /:id to verify polling is NOT blocked by POST 30 req/min rate limit
    let finalJob = null;
    for (let i = 0; i < 35; i++) {
      const r = await fetch(`${baseUrl}${pollUrl}`);
      assert.equal(r.status, 200);
      finalJob = (await r.json()).job;
    }
    assert.equal(finalJob.status, 'failed');
    assert.match(finalJob.errorMessage, /ECONNRESET|failed/i);

    // Server health stays unaffected after worker exception recovery
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);

    // Exceed 30 req/min POST limit on POST /api/tryon (1 already sent + 30 more -> 31st gets 429 RATE_LIMITED)
    let rateLimitedStatus = null;
    for (let i = 0; i < 31; i++) {
      const r = await fetch(`${baseUrl}/api/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gender: 'male',
          bodyBand: 'balanced',
          slot: 'top',
          productUrl: `https://www.flipkart.com/shirt/p/itm${200 + i}`,
        }),
      });
      if (r.status === 429) {
        rateLimitedStatus = r.status;
        const body = await r.json();
        assert.equal(body.code, 'RATE_LIMITED');
        break;
      }
    }
    assert.equal(rateLimitedStatus, 429);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
