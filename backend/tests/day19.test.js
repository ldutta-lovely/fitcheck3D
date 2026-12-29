import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { buildTryonCacheKey } from '../src/routes/tryon.js';

async function pollUntilDone(baseUrl, pollUrl, headers = {}) {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${baseUrl}${pollUrl}`, { headers });
    assert.equal(res.status, 200);
    const body = await res.json();
    if (body.job.status === 'completed' || body.job.status === 'failed') {
      return body.job;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('Polling timed out');
}

test('Try-on caching serves repeat renders free of quota and enforces daily anon/user limits', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    TRYON_DAILY_ANON_QUOTA: '2',
    TRYON_DAILY_USER_QUOTA: '4',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Anon quota initially 2
    const initQuota = await (await fetch(`${baseUrl}/api/tryon/quota`)).json();
    assert.equal(initQuota.limit, 2);
    assert.equal(initQuota.used, 0);
    assert.equal(initQuota.remaining, 2);
    assert.ok(initQuota.usageKey.startsWith('ip:'));

    // Reject non-boolean refresh
    const badRefresh = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        refresh: 'true',
        productUrl: 'https://www.myntra.com/tops/zara/1001/buy',
      }),
    });
    assert.equal(badRefresh.status, 422);

    // 2. First request misses cache, returns 202 + X-Cache: MISS, consumes 1 quota
    const reqPayload = {
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: 'https://www.myntra.com/tops/zara/1001/buy?utm_source=ig',
    };
    const miss1 = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqPayload),
    });
    assert.equal(miss1.status, 202);
    assert.equal(miss1.headers.get('x-cache'), 'MISS');
    const miss1Body = await miss1.json();
    assert.equal(miss1Body.cached, false);
    assert.equal(miss1Body.quota.remaining, 1);

    const finished1 = await pollUntilDone(baseUrl, miss1Body.pollUrl);
    assert.equal(finished1.status, 'completed');

    // 3. Second request (different tracking params, same canonical productUrl) hits cache!
    const hit1 = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/tops/zara/1001/buy',
      }),
    });
    assert.equal(hit1.status, 200);
    assert.equal(hit1.headers.get('x-cache'), 'HIT');
    const hit1Body = await hit1.json();
    assert.equal(hit1Body.cached, true);
    assert.equal(hit1Body.costInr, 0);
    assert.equal(hit1Body.job.status, 'completed');
    assert.equal(hit1Body.job.resultImageUrl, finished1.resultImageUrl);

    // Quota remained 1 used (cache hits are free)
    const afterHitQuota = await (await fetch(`${baseUrl}/api/tryon/quota`)).json();
    assert.equal(afterHitQuota.used, 1);
    assert.equal(afterHitQuota.remaining, 1);

    // 4. Consume 2nd anon quota via refresh: true on same product
    const refreshReq = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...reqPayload,
        refresh: true,
      }),
    });
    assert.equal(refreshReq.status, 202);
    const refreshBody = await refreshReq.json();
    assert.equal(refreshBody.quota.used, 2);
    assert.equal(refreshBody.quota.remaining, 0);
    await pollUntilDone(baseUrl, refreshBody.pollUrl);

    // 5. 3rd uncached request is blocked with 429 QUOTA_EXCEEDED + Retry-After
    const blockedReq = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/tops/zara/9999/buy',
      }),
    });
    assert.equal(blockedReq.status, 429);
    assert.ok(Number(blockedReq.headers.get('retry-after')) >= 60);
    const blockedBody = await blockedReq.json();
    assert.equal(blockedBody.code, 'QUOTA_EXCEEDED');
    assert.equal(blockedBody.reason, 'DAILY_QUOTA_EXCEEDED');

    // 6. Warm cached hit STILL works even when quota remaining is 0!
    const freeCachedEvenAfterCap = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqPayload),
    });
    assert.equal(freeCachedEvenAfterCap.status, 200);
    assert.equal(freeCachedEvenAfterCap.headers.get('x-cache'), 'HIT');

    // 7. Authenticated user gets separate dailyUserQuota (4)
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Asha',
        email: 'asha-day19@example.com',
        password: 'Password123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const { token } = await regRes.json();

    const userQuota = await (
      await fetch(`${baseUrl}/api/tryon/quota`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json();
    assert.ok(userQuota.usageKey.startsWith('user:'));
    assert.equal(userQuota.limit, 4);
    assert.equal(userQuota.used, 0);
    assert.equal(userQuota.remaining, 4);

    // 8. Cache hit with missing backing asset safely falls back to MISS instead of returning a broken URL
    const staleProductUrl = 'https://www.myntra.com/tops/mango/7777/buy';
    const staleCacheKey = buildTryonCacheKey({
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: staleProductUrl,
    });
    await store.upsertTryonCache({
      cacheKey: staleCacheKey,
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: staleProductUrl,
      resultImageUrl: '/api/tryon/assets/tryon_deleted_asset.svg',
      storageKey: 'tryon_deleted_asset.svg',
      provider: 'mock',
      ttlMs: 60000,
    });
    const staleRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: staleProductUrl,
      }),
    });
    assert.equal(staleRes.status, 202);
    assert.equal(staleRes.headers.get('x-cache'), 'MISS');
    const authHdr = { Authorization: `Bearer ${token}` };
    const staleJob = await pollUntilDone(baseUrl, (await staleRes.json()).pollUrl, authHdr);
    assert.equal(staleJob.status, 'completed');
    assert.notEqual(staleJob.resultImageUrl, '/api/tryon/assets/tryon_deleted_asset.svg');

    // 9. Expired cache entry falls back to MISS cleanly
    const expiredProductUrl = 'https://www.myntra.com/tops/mango/7778/buy';
    const expiredCacheKey = buildTryonCacheKey({
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: expiredProductUrl,
    });
    await store.upsertTryonCache({
      cacheKey: expiredCacheKey,
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: expiredProductUrl,
      resultImageUrl: staleJob.resultImageUrl,
      storageKey: staleJob.storageKey,
      provider: 'mock',
      ttlMs: -1000,
    });
    const expiredRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: expiredProductUrl,
      }),
    });
    assert.equal(expiredRes.status, 202);
    assert.equal(expiredRes.headers.get('x-cache'), 'MISS');
    await pollUntilDone(baseUrl, (await expiredRes.json()).pollUrl, authHdr);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Daily spend cap blocks excessive provider spend and provider failures never poison cache', async () => {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let failUpstream = true;
  const fetchImpl = async (url) => {
    const s = String(url);
    if (s === 'https://api.fashn.ai/v1/run') {
      if (failUpstream) {
        return {
          ok: false,
          status: 500,
          text: async () => 'Upstream FASHN outage',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 'fashn-ok', output: 'https://cdn.example.com/ok.png' }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => pngBytes,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'test-key',
    TRYON_COST_PER_RUN_INR: '6',
    TRYON_MAX_COST_INR: '15',
    TRYON_DAILY_ANON_QUOTA: '10',
    TRYON_DAILY_SPEND_CAP_INR: '15',
  });
  const app = createApp({ store, env, fetchImpl, skipDnsCheck: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Failing provider run must NOT poison cache and must refund failed quota/spend
    failUpstream = true;
    const failRun = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'male',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.ajio.com/men-shirt/p/4401',
      }),
    });
    assert.equal(failRun.status, 202);
    const failedJob = await pollUntilDone(baseUrl, (await failRun.json()).pollUrl);
    assert.equal(failedJob.status, 'failed');

    const refundedQuota = await (await fetch(`${baseUrl}/api/tryon/quota`)).json();
    assert.equal(refundedQuota.used, 0);
    assert.equal(refundedQuota.spendInr, 0);

    // 2. Two successful uncached runs (spend = 6 + 6 = 12) succeed and cache results
    failUpstream = false;
    for (const pid of ['4401', '4402']) {
      const okRun = await fetch(`${baseUrl}/api/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gender: 'male',
          bodyBand: 'balanced',
          slot: 'top',
          productUrl: `https://www.ajio.com/men-shirt/p/${pid}`,
        }),
      });
      assert.equal(okRun.status, 202);
      assert.equal(okRun.headers.get('x-cache'), 'MISS');
      const okJob = await pollUntilDone(baseUrl, (await okRun.json()).pollUrl);
      assert.equal(okJob.status, 'completed');
    }

    // 3. Next uncached product (would bring spend from 12 to 18 > cap 15) is blocked with DAILY_SPEND_CAP_EXCEEDED
    const overSpend = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'male',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.ajio.com/men-shirt/p/4403',
      }),
    });
    assert.equal(overSpend.status, 429);
    const overSpendBody = await overSpend.json();
    assert.equal(overSpendBody.code, 'QUOTA_EXCEEDED');
    assert.equal(overSpendBody.reason, 'DAILY_SPEND_CAP_EXCEEDED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
