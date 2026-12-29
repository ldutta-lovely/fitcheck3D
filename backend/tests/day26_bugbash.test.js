import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { matchBrandSize } from '../src/services/sizeEngine.js';
import { inferGarmentFromText } from '../src/services/slugClassifier.js';

test('Day 26 Bug-Bash: Slug classifier Indian ethnic wear, USD currency nulling, relaxed size alternate, and BMI bounds', async () => {
  const lehenga = inferGarmentFromText({
    url: 'https://www.meesho.com/fabindia-embroidered-festive-lehenga/p/demo1',
    fallbackGender: 'male',
  });
  assert.equal(lehenga.gender, 'female');
  assert.equal(lehenga.slot, 'dress');
  assert.equal(lehenga.style, 'anarkali');
  assert.equal(lehenga.inferredBrand, 'Fabindia');

  const sizeCharts = createMemoryStore();
  const rows = await sizeCharts.listBrandSizeCharts({ brand: 'Zara', gender: 'female', slot: 'top' });
  const relaxed = matchBrandSize({
    rows,
    chestCm: 92,
    waistCm: 74,
    slot: 'top',
    fitPref: 'relaxed',
  });
  assert.equal(relaxed.size, 'L');
  assert.equal(relaxed.alternateSize, 'M');

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: new Map([['content-type', 'text/html']]),
    text: async () => `
      <html><head>
        <script type="application/ld+json">
          {"@type":"Product","name":"Levi Shirt","offers":{"@type":"Offer","price":"39.99","priceCurrency":"USD"}}
        </script>
      </head></html>
    `,
  });

  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', TRYON_PROVIDER: 'mock' });
  const app = createApp({ store: sizeCharts, env, fetchImpl, skipDnsCheck: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const usdParse = await (
      await fetch(`${baseUrl}/api/parse-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://www.amazon.com/Levi-Shirt/dp/B0USDTEST' }),
      })
    ).json();
    assert.equal(usdParse.item.price, null);
    assert.equal(usdParse.item.currency, null);

    // Try-On rejects invalid BMI bounds cleanly (422)
    for (const badBmi of [-5, 5, 120, 'invalid']) {
      const res = await fetch(`${baseUrl}/api/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gender: 'female',
          bmi: badBmi,
          productUrl: 'https://www.myntra.com/p/1',
        }),
      });
      assert.equal(res.status, 422);
    }

    // Login against nonexistent email cleanly returns 401
    const unknownLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'does-not-exist@example.com', password: 'Password123!' }),
    });
    assert.equal(unknownLogin.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
