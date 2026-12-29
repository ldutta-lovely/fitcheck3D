import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

async function pollUntilDone(baseUrl, pollUrl, headers = {}) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${baseUrl}${pollUrl}`, { headers });
    assert.equal(res.status, 200);
    const body = await res.json();
    if (body.job.status === 'completed' || body.job.status === 'failed') {
      return body.job;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Polling timed out for ${pollUrl}`);
}

test('Bugfixes: AVIF storage, async provider status polling, lookupFn SSRF, and SVG sanitization', async () => {
  const avifBytes = Buffer.from([
    0x00, 0x00, 0x00, 0x1c,
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x61, 0x76, 0x69, 0x66, // 'avif'
    0x00, 0x00, 0x00, 0x00,
  ]);
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let pollCount = 0;
  let scenario = 'async-avif';

  const fetchImpl = async (url, init = {}) => {
    const s = String(url);
    if (s === 'https://api.fashn.ai/v1/run' && init.method === 'POST') {
      pollCount = 0;
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: `pred-${scenario}`, status: 'processing', output: null }),
      };
    }
    if (s.startsWith('https://api.fashn.ai/v1/status/')) {
      pollCount += 1;
      if (pollCount === 1) {
        return { ok: true, status: 200, json: async () => ({ id: 'pred', status: 'processing' }) };
      }
      if (scenario === 'ssrf-dl') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'completed', output: ['https://rebind.example.com/out.png'] }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'completed', output: ['https://cdn.example.com/out.avif'] }),
      };
    }
    if (s.includes('out.avif')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/avif']]),
        arrayBuffer: async () => avifBytes,
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => pngBytes,
    };
  };

  const lookupFn = async (host) => {
    if (host === 'rebind.example.com') return [{ address: '10.0.0.8', family: 4 }];
    return [{ address: '93.184.216.34', family: 4 }];
  };

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'live-test-key',
    TRYON_DAILY_ANON_QUOTA: '5',
  });
  // Intentionally omit skipDnsCheck so test verifies lookupFn is honored when NODE_ENV=test
  const app = createApp({ store, env, fetchImpl, lookupFn });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Async status polling + AVIF output stored and served safely
    scenario = 'async-avif';
    const avifCreate = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: '  Curvy  ',
        slot: 'top',
        productUrl: 'https://www.myntra.com/tops/only/101/buy',
      }),
    });
    assert.equal(avifCreate.status, 202);
    const avifCreated = await avifCreate.json();
    assert.equal(avifCreated.job.bodyBand, 'curvy');
    const avifDone = await pollUntilDone(baseUrl, avifCreated.pollUrl);
    assert.equal(avifDone.status, 'completed');
    assert.ok(avifDone.resultImageUrl.endsWith('.avif'));
    assert.ok(pollCount >= 2);

    const avifAsset = await fetch(`${baseUrl}${avifDone.resultImageUrl}`);
    assert.equal(avifAsset.status, 200);
    assert.equal(avifAsset.headers.get('content-type'), 'image/avif');
    assert.equal(avifAsset.headers.get('x-content-type-options'), 'nosniff');

    // 2. SSRF lookupFn blocks private DNS rebinding even in NODE_ENV=test and refunds failed quota
    scenario = 'ssrf-dl';
    const ssrfCreate = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/tops/only/202/buy',
      }),
    });
    assert.equal(ssrfCreate.status, 202);
    const ssrfDone = await pollUntilDone(baseUrl, (await ssrfCreate.json()).pollUrl);
    assert.equal(ssrfDone.status, 'failed');

    const quotaAfterSsrfFail = await (await fetch(`${baseUrl}/api/tryon/quota`)).json();
    assert.equal(quotaAfterSsrfFail.used, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Bugfixes: IDOR protection, SVG style escaping, global spend cap, cache isolation, trust proxy & deduplication', async () => {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // Sub-check A: Mock provider SVG style escaping, cache key isolation by query sort & garmentImageUrl, IDOR, TRUST_PROXY, dedup
  const storeA = createMemoryStore();
  const envA = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    TRYON_DAILY_ANON_QUOTA: '2',
    TRYON_DAILY_USER_QUOTA: '10',
    TRUST_PROXY: '1',
  });
  const appA = createApp({ store: storeA, env: envA });
  const serverA = appA.listen(0);
  await new Promise((resolve) => serverA.once('listening', resolve));
  const baseA = `http://127.0.0.1:${serverA.address().port}`;

  try {
    // Register User A & User B
    const regARes = await fetch(`${baseA}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User A', email: 'user-a-bugfix@example.com', password: 'Password123!' }),
    });
    assert.equal(regARes.status, 201);
    const regA = await regARes.json();

    const regBRes = await fetch(`${baseA}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User B', email: 'user-b-bugfix@example.com', password: 'Password123!' }),
    });
    assert.equal(regBRes.status, 201);
    const regB = await regBRes.json();

    // Create job as User A with malicious SVG style string
    const createA = await fetch(`${baseA}/api/tryon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regA.token}`,
      },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'Curvy',
        slot: 'top',
        style: '<script>alert(1)</script>',
        productUrl: 'https://www.myntra.com/p/555?b=2&a=1&utm_source=ig',
        garmentImageUrl: 'https://cdn.example.com/red-kurta.jpg',
      }),
    });
    assert.equal(createA.status, 202);
    const bodyA = await createA.json();
    assert.equal(bodyA.job.bodyBand, 'curvy');

    // IDOR check: unauthenticated & User B get 404 on User A's job
    const unauthPoll = await fetch(`${baseA}${bodyA.pollUrl}`);
    assert.equal(unauthPoll.status, 404);
    const otherUserPoll = await fetch(`${baseA}${bodyA.pollUrl}`, {
      headers: { Authorization: `Bearer ${regB.token}` },
    });
    assert.equal(otherUserPoll.status, 404);

    // Owner polls cleanly & verifies SVG strips tags from style
    const doneA = await pollUntilDone(baseA, bodyA.pollUrl, { Authorization: `Bearer ${regA.token}` });
    assert.equal(doneA.status, 'completed');
    const svgText = await (await fetch(`${baseA}${doneA.resultImageUrl}`)).text();
    assert.equal(svgText.includes('<script>'), false);

    // Canonical sorted query params + same garmentImageUrl/style hits cache!
    const cacheHitSorted = await fetch(`${baseA}/api/tryon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regA.token}`,
      },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'curvy',
        slot: 'top',
        style: '<script>alert(1)</script>',
        productUrl: 'https://www.myntra.com/p/555?a=1&b=2',
        garmentImageUrl: 'https://cdn.example.com/red-kurta.jpg',
      }),
    });
    assert.equal(cacheHitSorted.status, 200);
    assert.equal(cacheHitSorted.headers.get('x-cache'), 'HIT');

    // Different garmentImageUrl on the same productUrl must MISS instead of serving stale red-kurta!
    const differentVariant = await fetch(`${baseA}/api/tryon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regA.token}`,
      },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'curvy',
        slot: 'top',
        productUrl: 'https://www.myntra.com/p/555?a=1&b=2',
        garmentImageUrl: 'https://cdn.example.com/blue-kurta.jpg',
      }),
    });
    assert.equal(differentVariant.status, 202);
    assert.equal(differentVariant.headers.get('x-cache'), 'MISS');
    await pollUntilDone(baseA, (await differentVariant.json()).pollUrl, { Authorization: `Bearer ${regA.token}` });

    // TRUST_PROXY=1 isolates X-Forwarded-For quotas independently
    const p1 = await (await fetch(`${baseA}/api/tryon/quota`, { headers: { 'X-Forwarded-For': '203.0.113.10' } })).json();
    const p2 = await (await fetch(`${baseA}/api/tryon/quota`, { headers: { 'X-Forwarded-For': '203.0.113.20' } })).json();
    assert.notEqual(p1.usageKey, p2.usageKey);
  } finally {
    await new Promise((resolve) => serverA.close(resolve));
  }

  // Sub-check B: Global daily spend cap + synchronous concurrent duplicate coalescing under real HTTP delay
  const storeB = createMemoryStore();
  const envB = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'live-key',
    TRYON_COST_PER_RUN_INR: '6',
    TRYON_MAX_COST_INR: '15',
    TRYON_DAILY_USER_QUOTA: '5',
    TRYON_DAILY_SPEND_CAP_INR: '10',
  });
  const fetchFashn = async (url) => {
    if (String(url) === 'https://api.fashn.ai/v1/run') {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { ok: true, status: 200, json: async () => ({ id: 'ok', output: 'https://cdn.example.com/o.png' }) };
    }
    return { ok: true, status: 200, headers: new Map([['content-type', 'image/png']]), arrayBuffer: async () => pngBytes };
  };
  const appB = createApp({ store: storeB, env: envB, fetchImpl: fetchFashn, skipDnsCheck: true });
  const serverB = appB.listen(0);
  await new Promise((resolve) => serverB.once('listening', resolve));
  const baseB = `http://127.0.0.1:${serverB.address().port}`;

  try {
    const u1Res = await fetch(`${baseB}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User One', email: 'u1-cap@example.com', password: 'Password123!' }),
    });
    assert.equal(u1Res.status, 201);
    const u1 = await u1Res.json();

    const u2Res = await fetch(`${baseB}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User Two', email: 'u2-cap@example.com', password: 'Password123!' }),
    });
    assert.equal(u2Res.status, 201);
    const u2 = await u2Res.json();

    // Concurrent duplicate uncached POST by User One coalesces onto 1 job and charges quota once
    const [r1a, r1b] = await Promise.all([
      fetch(`${baseB}/api/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
        body: JSON.stringify({ gender: 'male', slot: 'top', productUrl: 'https://www.ajio.com/p/cap-1' }),
      }),
      fetch(`${baseB}/api/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
        body: JSON.stringify({ gender: 'male', slot: 'top', productUrl: 'https://www.ajio.com/p/cap-1' }),
      }),
    ]);
    assert.equal(r1a.status, 202);
    assert.equal(r1b.status, 202);
    const [b1a, b1b] = await Promise.all([r1a.json(), r1b.json()]);
    assert.equal(b1a.job.id, b1b.job.id);
    assert.ok(b1a.deduplicated || b1b.deduplicated);
    await pollUntilDone(baseB, b1a.pollUrl, { Authorization: `Bearer ${u1.token}` });

    const u1QuotaAfter = await (await fetch(`${baseB}/api/tryon/quota`, { headers: { Authorization: `Bearer ${u1.token}` } })).json();
    assert.equal(u1QuotaAfter.used, 1);

    // Second different user tries a ₹6 job -> global daily spend would be 12 > cap 10
    const r2 = await fetch(`${baseB}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
      body: JSON.stringify({ gender: 'male', slot: 'top', productUrl: 'https://www.ajio.com/p/cap-2' }),
    });
    assert.equal(r2.status, 429);
    const b2 = await r2.json();
    assert.equal(b2.code, 'QUOTA_EXCEEDED');
    assert.equal(b2.reason, 'DAILY_SPEND_CAP_EXCEEDED');
  } finally {
    await new Promise((resolve) => serverB.close(resolve));
  }
});

test('Bugfixes: MemoryStore bounds tryonJobs (<=1000) and tryonResultCache (<=500) eviction cleanly', async () => {
  const store = createMemoryStore();
  let oldestJobId = null;
  for (let i = 0; i < 1005; i++) {
    const j = await store.createTryonJob({
      provider: 'mock',
      status: 'completed',
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: `https://www.myntra.com/p/${i}`,
    });
    if (i === 0) oldestJobId = j.id;
  }
  assert.equal(await store.findTryonJobById(oldestJobId), null);

  for (let i = 0; i < 505; i++) {
    await store.upsertTryonCache({
      cacheKey: `cache-key-${i}`,
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: `https://www.myntra.com/p/${i}`,
      resultImageUrl: `/api/tryon/assets/k_${i}.svg`,
      storageKey: `k_${i}.svg`,
      provider: 'mock',
      ttlMs: 60000,
    });
  }
  assert.equal(await store.getTryonCache('cache-key-0'), null);
  assert.ok(await store.getTryonCache('cache-key-504'));
});
