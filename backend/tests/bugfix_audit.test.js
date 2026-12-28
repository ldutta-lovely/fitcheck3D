import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { extractMetadataFromHtml } from '../src/services/metadataExtractor.js';

async function startTestApp(opts = {}) {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', ...opts.envOverrides });
  const app = createApp({ store, env, ...opts });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Wildcard CORS_ORIGIN=* omits Access-Control-Allow-Credentials', async () => {
  const srv = await startTestApp({ envOverrides: { CORS_ORIGIN: '*' } });
  try {
    const res = await fetch(`${srv.baseUrl}/api/v1`, {
      headers: { Origin: 'https://random-client.example' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
  } finally {
    await srv.close();
  }
});

test('isDefault rejects non-boolean strings like "false" instead of coercing to true', async () => {
  const srv = await startTestApp();
  try {
    const reg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bug Audit', email: 'audit@example.com', password: 'password123' }),
    });
    const { token } = await reg.json();

    const badProfile = await fetch(`${srv.baseUrl}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        gender: 'female',
        heightCm: 162,
        weightKg: 58,
        isDefault: 'false',
      }),
    });
    assert.equal(badProfile.status, 400);
  } finally {
    await srv.close();
  }
});

test('Non-INR priceCurrency is omitted rather than mislabeled as INR', () => {
  const html = `
    <html><head>
      <script type="application/ld+json">
        {
          "@type": "Product",
          "name": "Amazon Essentials Cotton Tee",
          "offers": { "@type": "Offer", "price": "24.99", "priceCurrency": "USD" }
        }
      </script>
    </head></html>
  `;
  const meta = extractMetadataFromHtml(html, 'https://www.amazon.com/dp/B0USD123');
  assert.equal(meta.price, null);
  assert.equal(meta.ignoredCurrency, 'USD');
});

test('Short-link redirect updates resolved URL for slug classification and blocks unsafe retailer redirect', async () => {
  const fetchImpl = async (url) => {
    const s = String(url);
    if (s.includes('amzn.to/shirt')) {
      return {
        ok: false,
        status: 302,
        headers: new Map([['location', 'https://www.amazon.in/Van-Heusen-Mens-White-Linen-Shirt/dp/B0SHIRT1']]),
      };
    }
    if (s.includes('amzn.to/evil')) {
      return {
        ok: false,
        status: 302,
        headers: new Map([['location', 'https://unsupported-store.example/item/1']]),
      };
    }
    return {
      ok: false,
      status: 403,
      headers: new Map(),
    };
  };

  const srv = await startTestApp({ fetchImpl, skipDnsCheck: true });
  try {
    const okRes = await fetch(`${srv.baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://amzn.to/shirt', fallbackGender: 'male' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.item.url, 'https://www.amazon.in/Van-Heusen-Mens-White-Linen-Shirt/dp/B0SHIRT1');
    assert.equal(okBody.item.style, 'shirt');
    assert.equal(okBody.item.pattern, 'linen');

    const evilRes = await fetch(`${srv.baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://amzn.to/evil' }),
    });
    assert.equal(evilRes.status, 422);
    const evilBody = await evilRes.json();
    assert.equal(evilBody.code, 'UNSUPPORTED_RETAILER');
  } finally {
    await srv.close();
  }
});

test('Empty query params are safely ignored and repeated single-value query params return 400', async () => {
  const srv = await startTestApp();
  try {
    const emptyRes = await fetch(`${srv.baseUrl}/api/catalog?page=&limit=&minPrice=&maxPrice=`);
    assert.equal(emptyRes.status, 200);

    const repeatedRes = await fetch(`${srv.baseUrl}/api/catalog?q=kurta&q=shirt`);
    assert.equal(repeatedRes.status, 400);

    const statsEmpty = await fetch(`${srv.baseUrl}/api/stats?days=&limit=`);
    assert.equal(statsEmpty.status, 200);
  } finally {
    await srv.close();
  }
});
