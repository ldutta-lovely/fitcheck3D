import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Day 33 (v1.1): Multi-currency FX endpoints, catalog display conversion, and opt-in parse-url FX conversion work cleanly', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    CURRENCY_RATES_JSON: JSON.stringify({ USD: 0.012, EUR: 0.011, GBP: 0.0095, AED: 0.044 }),
  });

  const usdHtml = `
    <html>
      <head>
        <title>Blue Cotton Shirt - Amazon.in</title>
        <script type="application/ld+json">
          {"@type":"Product","name":"Blue Cotton Shirt","brand":"Zara","offers":{"price":"24.00","priceCurrency":"USD"}}
        </script>
      </head>
      <body></body>
    </html>
  `;
  const mockFetch = async () =>
    new Response(usdHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });

  const app = createApp({ store, env, fetchImpl: mockFetch });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. /api/currencies lists supported currencies & custom FX rates
    const curRes = await fetch(`${baseUrl}/api/currencies`);
    assert.equal(curRes.status, 200);
    assert.match(curRes.headers.get('cache-control'), /max-age=3600/);
    const curBody = await curRes.json();
    assert.equal(curBody.baseCurrency, 'INR');
    assert.equal(curBody.currencies.find((c) => c.code === 'USD').ratePerInr, 0.012);

    // 2. /api/currencies/convert converts between any supported pair
    const convRes = await fetch(`${baseUrl}/api/currencies/convert?amount=2000&from=INR&to=USD`);
    assert.equal(convRes.status, 200);
    const convBody = await convRes.json();
    assert.equal(convBody.convertedAmount, 24);
    assert.equal(convBody.formatted, '$24.00');

    // Invalid currency or duplicate currency param rejected cleanly
    const badConv = await fetch(`${baseUrl}/api/currencies/convert?amount=100&from=INR&to=XYZ`);
    assert.equal(badConv.status, 400);
    const inrConv = await fetch(`${baseUrl}/api/currencies/convert?amount=1000&from=INR&to=INR`);
    assert.equal(inrConv.status, 200);
    assert.equal((await inrConv.json()).formatted, '₹1,000');

    // 3. Catalog returns default INR structure when ?currency omitted, and adds displayPrice when ?currency=USD
    const defaultCat = await fetch(`${baseUrl}/api/catalog?limit=2`);
    assert.equal(defaultCat.status, 200);
    const defaultBody = await defaultCat.json();
    assert.equal(defaultBody.items[0].displayCurrency, undefined);

    const usdCat = await fetch(`${baseUrl}/api/catalog?limit=2&currency=usd`);
    assert.equal(usdCat.status, 200);
    const usdCatBody = await usdCat.json();
    assert.equal(usdCatBody.currency, 'USD');
    assert.equal(usdCatBody.items[0].displayCurrency, 'USD');
    assert.equal(usdCatBody.items[0].exchangeRate, 0.012);
    assert.ok(usdCatBody.items[0].formattedDisplayPrice.startsWith('$'));

    const itemRes = await fetch(`${baseUrl}/api/catalog/${usdCatBody.items[0].id}?currency=AED`);
    assert.equal(itemRes.status, 200);
    const itemBody = await itemRes.json();
    assert.equal(itemBody.item.displayCurrency, 'AED');
    assert.ok(itemBody.item.formattedDisplayPrice.startsWith('AED '));

    const badCat = await fetch(`${baseUrl}/api/catalog?currency=ZZZ`);
    assert.equal(badCat.status, 400);
    const dupCat = await fetch(`${baseUrl}/api/catalog?currency=USD&currency=EUR`);
    assert.equal(dupCat.status, 400);

    // Non-string targetCurrency on parse-url returns 422
    const badTargetParse = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.amazon.in/blue-cotton-shirt/dp/B09FXTEST1',
        targetCurrency: 123,
      }),
    });
    assert.equal(badTargetParse.status, 422);

    // 4. Parse-url default preserves omitting non-INR currency (backward compatible)
    const defaultParse = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.amazon.in/blue-cotton-shirt/dp/B09FXTEST1' }),
    });
    assert.equal(defaultParse.status, 200);
    const defParsedBody = await defaultParse.json();
    assert.equal(defParsedBody.item.price, null);
    assert.equal(defParsedBody.item.currency, null);

    // 5. Parse-url with convertCurrency=true + targetCurrency=EUR converts $24 USD -> INR 2000 & EUR 22.00
    const fxParse = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.amazon.in/blue-cotton-shirt/dp/B09FXTEST1',
        convertCurrency: true,
        targetCurrency: 'EUR',
      }),
    });
    assert.equal(fxParse.status, 200);
    const fxBody = await fxParse.json();
    assert.equal(fxBody.cached, false);
    assert.equal(fxBody.item.price, 2000);
    assert.equal(fxBody.item.currency, 'INR');
    assert.equal(fxBody.item.fxConverted, true);
    assert.equal(fxBody.item.originalCurrency, 'USD');
    assert.equal(fxBody.item.originalPrice, 24);
    assert.equal(fxBody.item.displayCurrency, 'EUR');
    assert.equal(fxBody.item.displayPrice, 22);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Day 33 (v1.1): parseCurrencyRatesConfig ignores non-positive or malformed JSON safely', async () => {
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    CURRENCY_RATES_JSON: '{"USD":-5,"EUR":"not-a-number"}',
  });
  assert.ok(env.currencyRates.USD > 0);
  assert.ok(env.currencyRates.EUR > 0);
});
