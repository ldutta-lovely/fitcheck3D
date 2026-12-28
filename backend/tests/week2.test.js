import assert from 'node:assert/strict';
import test from 'node:test';
import { BRAND_SIZE_CHARTS } from '../data/brandSizeCharts.js';
import { SEED_CATALOG_ITEMS } from '../data/catalogSeed.js';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { detectPlatformFromUrl, rewriteAffiliateUrl } from '../src/services/affiliateRewriter.js';

async function withServer(fn) {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'test-secret-key-for-unit-tests-1234',
    AMAZON_TAG: 'mytesttag-21',
    CUELINKS_PID: 'TEST_PID',
    ADMITAD_CODE: 'testadmitad',
    MEESHO_CREATOR_ID: 'testcreator',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Seed data contains 100+ catalog items across all 4 platforms and all 7 brand size charts', () => {
  assert.ok(SEED_CATALOG_ITEMS.length >= 100);
  const platforms = new Set(SEED_CATALOG_ITEMS.map((i) => i.platform));
  for (const p of ['myntra', 'amazon', 'flipkart', 'meesho']) {
    assert.ok(platforms.has(p), `Missing platform ${p}`);
  }
  const brands = new Set(BRAND_SIZE_CHARTS.map((r) => r.brand));
  for (const b of ["Levi's", 'H&M', 'Zara', 'Anouk', 'Libas', 'Roadster', 'Snitch']) {
    assert.ok(brands.has(b), `Missing brand size chart for ${b}`);
  }
});

test('GET /api/catalog supports filtering, search, sorting, pagination, and live size matching', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/catalog?gender=female&platform=myntra&limit=10&page=1&chestCm=92&waistCm=75&hipCm=100`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.items.length, 10);
    assert.equal(body.pagination.total, 15);
    assert.ok(body.items.every((i) => i.gender === 'female' && i.platform === 'myntra'));
    assert.ok(body.items.every((i) => i.affiliateUrl.includes('linksredirect.com/?pid=TEST_PID')));
    assert.ok(body.items.every((i) => i.sizeMatch && typeof i.sizeMatch.size === 'string'));

    const search = await fetch(`${baseUrl}/api/catalog?q=Anarkali&includeSizeCharts=true`);
    assert.equal(search.status, 200);
    const searchBody = await search.json();
    assert.ok(searchBody.items.length >= 1);
    assert.ok(Array.isArray(searchBody.items[0].sizeChart));

    const detail = await fetch(`${baseUrl}/api/catalog/${searchBody.items[0].externalId}`);
    assert.equal(detail.status, 200);
    const detailBody = await detail.json();
    assert.equal(detailBody.item.externalId, searchBody.items[0].externalId);
  });
});

test('GET /api/size-charts and POST /api/size-charts/match recommend brand-specific sizes', async () => {
  await withServer(async (baseUrl) => {
    const list = await fetch(`${baseUrl}/api/size-charts?brand=Zara&gender=female&slot=top`);
    assert.equal(list.status, 200);
    const listBody = await list.json();
    assert.ok(listBody.count >= 4);

    const zaraMatch = await fetch(`${baseUrl}/api/size-charts/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Zara', gender: 'female', slot: 'top', chestCm: 90, waistCm: 72, fitPref: 'regular' }),
    });
    assert.equal(zaraMatch.status, 200);
    const zaraBody = await zaraMatch.json();
    assert.equal(zaraBody.usedFallback, false);
    assert.equal(zaraBody.match.brand, 'Zara');
    assert.equal(zaraBody.match.size, 'M');

    const fallbackMatch = await fetch(`${baseUrl}/api/size-charts/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'UnknownBrand', gender: 'male', slot: 'bottom', waistCm: 82, hipCm: 98 }),
    });
    assert.equal(fallbackMatch.status, 200);
    const fbBody = await fallbackMatch.json();
    assert.equal(fbBody.usedFallback, true);
    assert.equal(fbBody.match.brand, 'Standard');
  });
});

test('Server-side affiliate rewriter detects hostnames securely and rewrites single/batch URLs', async () => {
  assert.equal(detectPlatformFromUrl('https://evil-myntra.com/shirt'), 'other');
  assert.equal(detectPlatformFromUrl('https://www.myntra.com/kurtas/anouk/123/buy'), 'myntra');
  assert.equal(detectPlatformFromUrl('https://www.amazon.in/dp/B09EXAMPLE'), 'amazon');
  assert.equal(detectPlatformFromUrl('https://www.flipkart.com/item/p/itm123'), 'flipkart');
  assert.equal(detectPlatformFromUrl('https://www.meesho.com/kurti/p/abc'), 'meesho');
  assert.equal(rewriteAffiliateUrl('javascript:alert(1)').ok, false);

  await withServer(async (baseUrl) => {
    const single = await fetch(`${baseUrl}/api/affiliate/rewrite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.amazon.in/dp/B09EXAMPLE' }),
    });
    assert.equal(single.status, 200);
    const sBody = await single.json();
    assert.equal(sBody.platform, 'amazon');
    assert.ok(sBody.affiliateUrl.includes('tag=mytesttag-21'));

    const batch = await fetch(`${baseUrl}/api/affiliate/rewrite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        urls: [
          'https://www.flipkart.com/jeans/p/itm1',
          'https://www.meesho.com/palazzo/p/p2',
          'http://127.0.0.1/internal',
        ],
      }),
    });
    assert.equal(batch.status, 200);
    const bBody = await batch.json();
    assert.equal(bBody.results.length, 3);
    assert.ok(bBody.results[0].affiliateUrl.includes('ad.admitad.com/g/testadmitad'));
    assert.ok(bBody.results[1].affiliateUrl.includes('creator=testcreator'));
    assert.equal(bBody.results[2].ok, false);
  });
});

test('Week 2 edge cases: invalid measurements return 400 and unordered chart rows sort cleanly', async () => {
  const { matchBrandSize } = await import('../src/services/sizeEngine.js');
  const unorderedRows = [
    { brand: 'Zara', sizeLabel: 'XL', chestMinCm: 99, chestMaxCm: 105, waistMinCm: 81, waistMaxCm: 87 },
    { brand: 'Zara', sizeLabel: 'S', chestMinCm: 83, chestMaxCm: 87, waistMinCm: 65, waistMaxCm: 69 },
    { brand: 'Zara', sizeLabel: 'M', chestMinCm: 88, chestMaxCm: 92, waistMinCm: 70, waistMaxCm: 74 },
  ];
  const matched = matchBrandSize({ rows: unorderedRows, chestCm: 85, waistCm: 67, slot: 'top' });
  assert.equal(matched.size, 'S');

  await withServer(async (baseUrl) => {
    const badCatalogMeas = await fetch(`${baseUrl}/api/catalog?chestCm=abc`);
    assert.equal(badCatalogMeas.status, 400);

    const badRangeMeas = await fetch(`${baseUrl}/api/size-charts/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Zara', gender: 'female', slot: 'top', chestCm: -10 }),
    });
    assert.equal(badRangeMeas.status, 400);

    const badSort = await fetch(`${baseUrl}/api/catalog?sort=hacked`);
    assert.equal(badSort.status, 400);

    const validRes = await fetch(`${baseUrl}/api/catalog?limit=1`);
    const validBody = await validRes.json();
    assert.equal(typeof validBody.items[0].discountPct, 'number');
    assert.equal(typeof validBody.items[0].estCommissionInr, 'number');
  });
});
