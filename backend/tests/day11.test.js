import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { extractMetadataFromHtml } from '../src/services/metadataExtractor.js';

test('extractMetadataFromHtml extracts JSON-LD Product and OpenGraph with decoded HTML entities', () => {
  const html = `
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="OG Kurta &amp; Set" />
        <meta property="og:image" content="https://assets.myntassets.com/demo/kurta.jpg" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "BreadcrumbList" },
              {
                "@type": "Product",
                "name": "Anouk Women&#39;s Terracotta Kurta",
                "brand": { "@type": "Brand", "name": "Anouk" },
                "image": ["https://assets.myntassets.com/demo/kurta-hd.jpg"],
                "offers": { "@type": "Offer", "price": "1,299", "priceCurrency": "INR" }
              }
            ]
          }
        </script>
      </head>
    </html>
  `;
  const meta = extractMetadataFromHtml(html);
  assert.equal(meta.title, "Anouk Women's Terracotta Kurta");
  assert.equal(meta.brand, 'Anouk');
  assert.equal(meta.price, 1299);
  assert.equal(meta.thumbnailUrl, 'https://assets.myntassets.com/demo/kurta-hd.jpg');
});

test('POST /api/parse-url parses supported URLs, rejects unsupported retailers, and handles fetch failures', async () => {
  const mockHtml = `
    <html><head>
      <meta property="og:title" content="Snitch Men Black Oversized Tee" />
      <meta property="product:brand" content="Snitch" />
      <meta property="product:price:amount" content="799" />
      <meta property="og:image" content="https://cdn.example.com/tee.webp" />
    </head></html>
  `;

  const fetchImpl = async (url) => {
    if (String(url).includes('blocked')) {
      return { ok: false, status: 403, headers: new Map() };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html; charset=utf-8']]),
      text: async () => mockHtml,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env, fetchImpl });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const okRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/tshirts/snitch/men-black-oversized-tee/2849201/buy',
        fallbackGender: 'male',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.source, 'live_metadata');
    assert.equal(okBody.item.title, 'Snitch Men Black Oversized Tee');
    assert.equal(okBody.item.brand, 'Snitch');
    assert.equal(okBody.item.price, 799);
    assert.equal(okBody.item.currency, 'INR');
    assert.equal(okBody.item.isCustom, true);

    const unsupportedRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://random-unknown-shop.com/item/123' }),
    });
    assert.equal(unsupportedRes.status, 422);
    const unsupBody = await unsupportedRes.json();
    assert.equal(unsupBody.code, 'UNSUPPORTED_RETAILER');

    const blockedRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.amazon.in/dp/blocked123' }),
    });
    assert.equal(blockedRes.status, 200);
    const blockedBody = await blockedRes.json();
    assert.equal(blockedBody.source, 'slug_fallback');
    assert.equal(blockedBody.item.price, null);

    // Tracking query params canonicalize to same parsed item ID, and protocol-relative images resolve
    const withUtm = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.myntra.com/tshirts/snitch/men-black-oversized-tee/2849201/buy?utm_source=ig&fbclid=123',
        fallbackGender: 'male',
      }),
    });
    const utmBody = await withUtm.json();
    assert.equal(utmBody.item.id, okBody.item.id);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('extractMetadataFromHtml resolves protocol-relative images and strips retailer title suffixes', () => {
  const html = `
    <html><head>
      <title>Buy Indigo Straight Kurta Online - Myntra</title>
      <meta property="og:image" content="//assets.myntassets.com/h_480/kurta.jpg" />
    </head></html>
  `;
  const meta = extractMetadataFromHtml(html, 'https://www.myntra.com/kurtas/demo');
  assert.equal(meta.title, 'Indigo Straight Kurta');
  assert.equal(meta.thumbnailUrl, 'https://assets.myntassets.com/h_480/kurta.jpg');
});
