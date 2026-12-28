import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Day 15 E2E: Auth -> Profile -> Catalog -> Brand Sizing -> Parse URL -> Image Proxy -> Rewrite -> Saved Look -> Clicks & Stats', async () => {
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const fetchImpl = async (url) => {
    const s = String(url);
    if (s.includes('cdn.myntassets.com')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => jpegBytes,
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => `
        <html><head>
          <meta property="og:title" content="Libas Women Sage Printed Palazzo" />
          <meta property="product:brand" content="Libas" />
          <meta property="product:price:amount" content="749" />
          <meta property="og:image" content="https://cdn.myntassets.com/palazzo.jpg" />
        </head></html>
      `,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'e2e-integration-secret-key-123456',
    AMAZON_TAG: 'e2etag-21',
    CUELINKS_PID: 'E2E_PID',
  });
  const app = createApp({ store, env, fetchImpl, skipDnsCheck: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Register & Login
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ananya', email: 'ananya@fitcheck.in', password: 'password123' }),
    });
    assert.equal(regRes.status, 201);
    const { token } = await regRes.json();

    // 2. Create Body Profile
    const profRes = await fetch(`${baseUrl}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        label: 'My Real Body',
        gender: 'female',
        heightCm: 160,
        weightKg: 62,
        shape: 'balanced',
        skinToneId: 'wheatish',
        fitPref: 'regular',
        customMeasurements: { chest: 92, waist: 75, hip: 100 },
        isDefault: true,
      }),
    });
    assert.equal(profRes.status, 201);
    const { profile } = await profRes.json();

    // 3. Browse Catalog with live measurements
    const catRes = await fetch(
      `${baseUrl}/api/catalog?gender=female&slot=top&limit=5&chestCm=92&waistCm=75&hipCm=100`
    );
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.ok(catBody.items.length > 0);
    const topItem = catBody.items[0];
    assert.ok(topItem.sizeMatch?.size);

    // 4. Verify Brand Size Chart Match
    const szRes = await fetch(`${baseUrl}/api/size-charts/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: topItem.sizeChartBrand || topItem.brand,
        gender: 'female',
        slot: 'top',
        chestCm: 92,
        waistCm: 75,
        hipCm: 100,
      }),
    });
    assert.equal(szRes.status, 200);
    const szBody = await szRes.json();
    assert.equal(szBody.match.size, topItem.sizeMatch.size);

    // 5. Paste URL (MISS then HIT)
    const parse1 = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.myntra.com/palazzos/libas/sage-palazzo/999/buy' }),
    });
    assert.equal(parse1.status, 200);
    assert.equal(parse1.headers.get('x-cache'), 'MISS');
    const parsedBody = await parse1.json();
    assert.equal(parsedBody.item.slot, 'bottom');
    assert.equal(parsedBody.item.style, 'palazzo');

    const parse2 = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.myntra.com/palazzos/libas/sage-palazzo/999/buy' }),
    });
    assert.equal(parse2.headers.get('x-cache'), 'HIT');

    // 6. Proxy product thumbnail safely
    const imgRes = await fetch(
      `${baseUrl}/api/image-proxy?url=${encodeURIComponent(parsedBody.item.thumbnailUrl)}`
    );
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/jpeg');

    // 7. Rewrite affiliate link
    const affRes = await fetch(`${baseUrl}/api/affiliate/rewrite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: parsedBody.item.url }),
    });
    assert.equal(affRes.status, 200);
    const affBody = await affRes.json();
    assert.ok(affBody.affiliateUrl.includes('pid=E2E_PID'));

    // 8. Save Look combining catalog top + parsed bottom linked to Body Profile
    const lookRes = await fetch(`${baseUrl}/api/looks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: 'Festive Kurta + Libas Palazzo',
        swatch: topItem.color,
        gender: 'female',
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        shape: profile.shape,
        skinToneId: profile.skinToneId,
        fitPref: profile.fitPref,
        activeOutfitMode: 'separates',
        profileId: profile.id,
        topItem: {
          id: topItem.id,
          title: topItem.title,
          brand: topItem.brand,
          platform: topItem.platform,
          slot: topItem.slot,
          style: topItem.style,
          color: topItem.color,
          pattern: topItem.pattern,
          price: topItem.priceInr,
          url: topItem.productUrl,
        },
        bottomItem: parsedBody.item,
      }),
    });
    assert.equal(lookRes.status, 201);

    // 9. Track Click & Verify Stats
    const clkRes = await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title: parsedBody.item.title,
        platform: parsedBody.item.platform,
        priceInr: parsedBody.item.price,
        recommendedSize: szBody.match.size,
        targetUrl: affBody.affiliateUrl,
        itemRef: parsedBody.item.id,
      }),
    });
    assert.equal(clkRes.status, 201);

    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const statsBody = await statsRes.json();
    assert.equal(statsBody.totalClicks, 1);
    assert.equal(statsBody.totalGrossInr, 749);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
