import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { inferGarmentFromText } from '../src/services/slugClassifier.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Migration 002 defines parsed_url_cache table', async () => {
  const sql = await fs.readFile(path.resolve(__dirname, '../migrations/002_url_cache_and_parsed_items.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS parsed_url_cache\b/i);
});

test('Slug classifier respects word boundaries (flared does not match red, t-shirt does not match shirt)', () => {
  const res = inferGarmentFromText({
    url: 'https://www.myntra.com/jeans/levis/flared-blue-denim-jeans/1234/buy',
    fallbackGender: 'female',
  });
  assert.equal(res.slot, 'bottom');
  assert.equal(res.style, 'jeans');
  assert.equal(res.color, '#4b6e8c'); // blue, NOT #8f3d2e red!

  const tee = inferGarmentFromText({
    url: 'https://www.amazon.in/Mens-Solid-Cotton-T-Shirt/dp/B0DEMO123',
    fallbackGender: 'male',
  });
  assert.equal(tee.slot, 'top');
  assert.equal(tee.style, 'tshirt'); // NOT button shirt
  assert.equal(tee.gender, 'male');

  // Short sleeve shirt & short kurta must not misclassify as bottom/shorts
  const shortSleeveShirt = inferGarmentFromText({
    url: 'https://www.myntra.com/shirts/roadster/mens-short-sleeve-linen-shirt/555/buy',
    fallbackGender: 'male',
  });
  assert.equal(shortSleeveShirt.slot, 'top');
  assert.equal(shortSleeveShirt.style, 'shirt');
  assert.equal(shortSleeveShirt.inferredBrand, 'Roadster');

  const shortKurta = inferGarmentFromText({
    url: 'https://www.myntra.com/kurtas/anouk/women-short-printed-kurta/556/buy',
    fallbackGender: 'female',
  });
  assert.equal(shortKurta.slot, 'top');
  assert.equal(shortKurta.style, 'kurta');
  assert.equal(shortKurta.inferredBrand, 'Anouk');
});

test('POST /api/parse-url falls back gracefully to slug inference when retailer blocks requests', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('meesho.com')) {
      return { ok: false, status: 403, headers: new Map() };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => `
        <html><head>
          <meta property="og:title" content="Anouk Women Maroon Block-Print Kurta" />
          <meta property="product:brand" content="Anouk" />
          <meta property="product:price:amount" content="899" />
          <meta property="og:image" content="https://assets.myntassets.com/kurta.jpg" />
        </head></html>
      `,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env, fetchImpl });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const blockedRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.meesho.com/women-maroon-printed-anarkali-kurti-gown/p/5x9k2p',
      }),
    });
    assert.equal(blockedRes.status, 200);
    const blocked = await blockedRes.json();
    assert.equal(blocked.source, 'slug_fallback');
    assert.equal(blocked.confidence, 'medium');
    assert.equal(blocked.item.slot, 'dress');
    assert.equal(blocked.item.style, 'anarkali');
    assert.equal(blocked.item.color, '#8f3d2e');
    assert.equal(blocked.item.price, null);
    assert.equal(blocked.item.brand, null);
    assert.ok(blocked.missingFields.includes('price'));
    assert.ok(blocked.warnings.length >= 1);

    const liveRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/kurtas/anouk/1234/buy',
      }),
    });
    assert.equal(liveRes.status, 200);
    const live = await liveRes.json();
    assert.equal(live.source, 'live_metadata');
    assert.equal(live.confidence, 'high');
    assert.equal(live.item.slot, 'top');
    assert.equal(live.item.style, 'kurta');
    assert.equal(live.item.color, '#8f3d2e');
    assert.equal(live.item.pattern, 'blockprint');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
