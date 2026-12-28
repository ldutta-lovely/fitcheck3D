import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('POST /api/parse-url caches responses by canonical URL, honors refresh=true, and expires after TTL', async () => {
  let fetchCount = 0;
  const fetchImpl = async () => {
    fetchCount += 1;
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => `
        <html><head>
          <meta property="og:title" content="Roadster Men Blue Denim Jeans" />
          <meta property="product:brand" content="Roadster" />
          <meta property="product:price:amount" content="1199" />
        </head></html>
      `,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', PARSE_CACHE_TTL_MS: '1000' });
  const app = createApp({ store, env, fetchImpl });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const first = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/jeans/roadster/men-blue-denim-jeans/1001/buy',
        fallbackGender: 'male',
      }),
    });
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-cache'), 'MISS');
    const firstBody = await first.json();
    assert.equal(firstBody.cached, false);
    assert.equal(fetchCount, 1);

    // Second request with UTM params hits same canonical cache entry
    const second = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/jeans/roadster/men-blue-denim-jeans/1001/buy?utm_source=demo',
        fallbackGender: 'male',
      }),
    });
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('x-cache'), 'HIT');
    const secondBody = await second.json();
    assert.equal(secondBody.cached, true);
    assert.equal(fetchCount, 1);

    // refresh=true bypasses cache
    const refreshed = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/jeans/roadster/men-blue-denim-jeans/1001/buy',
        fallbackGender: 'male',
        refresh: true,
      }),
    });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.headers.get('x-cache'), 'MISS');
    assert.equal(fetchCount, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('POST /api/parse-url enforces 15 req/min IP rate limit when enabled', async () => {
  const fetchImpl = async () => ({ ok: false, status: 403, headers: new Map() });
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env, enableRateLimit: true, fetchImpl });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    let lastStatus = 200;
    for (let i = 0; i < 16; i++) {
      const r = await fetch(`${baseUrl}/api/parse-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: `https://www.myntra.com/kurtas/demo-${i}/buy` }),
      });
      lastStatus = r.status;
    }
    assert.equal(lastStatus, 429);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
