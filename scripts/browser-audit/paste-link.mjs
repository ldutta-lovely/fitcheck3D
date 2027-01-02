import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

assert(process.env.FITCHECK_BACKEND_DIR, 'Set FITCHECK_BACKEND_DIR to the backend directory on back-end.');
const fromBackend = path => import(pathToFileURL(resolve(process.env.FITCHECK_BACKEND_DIR, path)).href);
const [{ createApp }, { getEnv }, { createMemoryStore }] = await Promise.all([
  fromBackend('src/app.js'), fromBackend('src/config/env.js'), fromBackend('src/db/memoryStore.js'),
]);

const dress = {
  url: 'https://www.myntra.com/dresses/sample/midi-dress/99990001/buy',
  title: 'Sample Cotton Midi Dress', brand: 'Example Thread', price: 1299,
  image: 'https://cdn.myntassets.com/day14-preview.png',
};
const shirt = {
  url: 'https://www.ajio.com/day14-men-cotton-shirt/p/99990001_navy',
  title: 'Sample Men Cotton Shirt', brand: 'Example Weaver', price: 749,
  image: 'https://images.ajio.com/day14-unavailable.png',
};
const unavailable = 'https://www.myntra.com/dresses/sample/midi-dress/99990002/buy';
const delayed = 'https://www.myntra.com/dresses/sample/midi-dress/99990003/buy';
const raster = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const slowReturned = Promise.withResolvers();
let slowStarted = false;

function metadata(product) {
  return new Response([
    `<meta property="og:title" content="${product.title}">`,
    `<meta property="product:brand" content="${product.brand}">`,
    `<meta property="product:price:amount" content="${product.price}">`,
    '<meta property="product:price:currency" content="INR">',
    `<meta property="og:image" content="${product.image}">`,
  ].join(''), { headers: { 'Content-Type': 'text/html' } });
}

const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
const backend = createApp({
  env,
  store: createMemoryStore(),
  fetchImpl: async input => {
    const url = String(input);
    if (url === dress.image) return new Response(raster, { headers: { 'Content-Type': 'image/png' } });
    if (url === delayed) {
      slowStarted = true;
      await new Promise(resolveDelay => setTimeout(resolveDelay, 3000));
      slowReturned.resolve();
      return metadata({ ...dress, title: 'Delayed Product' });
    }
    if (url === dress.url) return metadata(dress);
    if (url === shirt.url) return metadata(shirt);
    return new Response('', { status: 503 });
  },
}).listen(0, '127.0.0.1');
await new Promise((ready, reject) => {
  backend.once('listening', ready);
  backend.once('error', reject);
});
process.env.FITCHECK_CATALOG_PROXY_TARGET = `http://127.0.0.1:${backend.address().port}`;

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = server.resolvedUrls.local[0];
const isParse = url => new URL(url).pathname === '/api/parse-url';

async function openPaste(page) {
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Paste Link' }).click();
  const input = page.getByRole('textbox', { name: 'Product URL' });
  await expect(input).toBeVisible();
  return async (url) => {
    await input.fill(url);
    await input.press('Enter');
  };
}

try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const errors = [];
    const desktop = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    for (const page of [desktop, mobile]) page.on('pageerror', error => errors.push(error.message));

    const requests = [];
    desktop.on('request', request => {
      if (isParse(request.url())) requests.push(request.postDataJSON());
    });
    const analyze = await openPaste(desktop);
    await analyze('https://shop.example/unsupported-dress');
    await expect(desktop.getByRole('alert')).toContainText('Choose a product link');
    assert.equal(requests.length, 0);

    const region = desktop.getByRole('region', { name: 'Product preview' });
    await analyze(unavailable);
    await expect(region.getByText('Price unavailable', { exact: true })).toBeVisible();
    await expect(region.getByText('Brand unavailable', { exact: true })).toBeVisible();
    await expect(region.getByText('Product photo unavailable', { exact: true })).toBeVisible();
    await expect(region.getByRole('status')).toContainText('estimated from the link');
    await desktop.getByRole('button', { name: 'Put on My 3D Model' }).click();
    await expect(desktop.getByText('Price unavailable', { exact: true })).toBeVisible();
    await desktop.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Paste Link' }).click();

    const oldRequest = desktop.waitForRequest(request => isParse(request.url()) && request.postDataJSON().url === delayed);
    await analyze(delayed);
    await oldRequest;
    await expect(desktop.getByText('Looking up retailer details…', { exact: true })).toBeVisible();
    await expect.poll(() => slowStarted).toBe(true);
    await analyze(dress.url);
    const image = region.getByRole('img', { name: `${dress.title} product photo` });
    await expect(region.getByRole('textbox', { name: 'Product title' })).toHaveValue(dress.title);
    await expect(region.getByText(dress.brand, { exact: true })).toBeVisible();
    await expect(region.getByText('₹1,299', { exact: true })).toBeVisible();
    await expect.poll(() => image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
    assert.equal(new URL(await image.getAttribute('src'), origin).pathname, '/api/image-proxy');
    await slowReturned.promise;
    await expect(region.getByRole('textbox', { name: 'Product title' })).toHaveValue(dress.title);
    assert.deepEqual(requests.map(({ url, fallbackGender }) => [url, fallbackGender]), [unavailable, delayed, dress.url].map(url => [url, 'female']));
    await desktop.getByRole('button', { name: 'Put on My 3D Model' }).click();
    await expect(desktop.getByText('Active: female.glb (7 morphs)')).toBeAttached({ timeout: 60000 });
    await expect(desktop.getByRole('combobox', { name: `Silhouette for ${dress.title}` })).toHaveValue('midi_dress');

    let failures = 2;
    await mobile.route(isParse, route => failures-- > 0
      ? route.fulfill({ status: 503, json: { error: 'Test outage' } }) : route.continue());
    const analyzeMobile = await openPaste(mobile);
    await analyzeMobile(shirt.url);
    await expect(mobile.getByRole('alert')).toContainText('preview service');
    await mobile.getByRole('button', { name: 'Retry lookup', exact: true }).click();
    await expect(mobile.getByRole('button', { name: 'Use URL estimate' })).toBeVisible();
    await mobile.getByRole('button', { name: 'Use URL estimate' }).click();
    const mobilePreview = mobile.getByRole('region', { name: 'Product preview' });
    await expect(mobilePreview.getByText('Price unavailable', { exact: true })).toBeVisible();
    await mobile.getByRole('button', { name: 'Retry retailer lookup' }).click();
    await expect(mobilePreview.getByText(shirt.brand, { exact: true })).toBeVisible();
    await expect(mobilePreview.getByText('₹749', { exact: true })).toBeVisible();
    await expect(mobilePreview.getByText('Product photo unavailable', { exact: true })).toBeVisible();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await mobile.locator('input[type="file"]').setInputFiles({ name: 'swatch.png', mimeType: 'image/png', buffer: raster });
    await expect(mobile.getByRole('button', { name: 'Remove uploaded photo' })).toBeVisible();
    await mobile.getByRole('button', { name: 'Remove uploaded photo' }).click();
    await mobile.getByRole('button', { name: 'Put on My 3D Model' }).click();
    await expect(mobile.getByText('Active: male.glb (7 morphs)')).toBeAttached({ timeout: 60000 });
    await mobile.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
    const outfit = mobile.getByRole('dialog', { name: 'Outfit and Buy' });
    await expect(outfit.getByRole('combobox', { name: `Silhouette for ${shirt.title}` })).toHaveValue('shirt');
    await expect(outfit.getByRole('combobox', { name: /Silhouette for .*Chino/ })).toBeVisible();
    const buy = outfit.getByRole('link', { name: `Buy on AJIO: ${shirt.title} (opens in a new tab)` });
    assert.equal(new URL(await buy.getAttribute('href')).searchParams.get('url'), shirt.url);
    assert.deepEqual(errors, []);
    console.log('PASS product metadata, proxied image, stale request cancellation, retries, photo controls, and try-on on both avatars');
  } finally {
    await browser.close();
  }
} finally {
  await Promise.all([server.httpServer, backend].map(instance =>
    new Promise((resolveClose, reject) => instance.close(error => error ? reject(error) : resolveClose()))));
}
