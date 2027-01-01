import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const output = 'reports/browser-audit/day11';
await mkdir(output, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = server.resolvedUrls.local[0];
const isCatalogPage = url => new URL(url).pathname === '/api/catalog';

async function checkCatalog(browser, gender) {
  const mobile = gender === 'male';
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().includes('Catalog outfit generation failed')) errors.push(message.text());
  });

  try {
    const catalogRequests = [];
    page.on('request', request => {
      if (isCatalogPage(request.url())) catalogRequests.push(new URL(request.url()).searchParams);
    });
    let failNext = !mobile;
    let finishLoading;
    const loadingGate = new Promise(resolve => { finishLoading = resolve; });
    await page.route(isCatalogPage, async route => {
      if (!failNext) return route.continue();
      failNext = false;
      await loadingGate;
      await route.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } });
    });

    await page.goto(`${origin}?g=${gender}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    const previewRegion = page.getByRole('region', { name: '3D fitting preview' });
    await expect(page.getByText(`Active: ${gender}.glb (7 morphs)`)).toBeAttached({ timeout: 60000 });
    await nav.getByRole('button', { name: 'Catalog', exact: true }).click();
    const results = page.getByRole('region', { name: 'Catalog results' });
    if (!mobile) {
      await expect(results).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByRole('status').filter({ hasText: 'Loading catalog products' })).toBeAttached();
      finishLoading();
      await expect(results.getByRole('alert')).toContainText('Couldn’t load catalog products.');
      await expect(results.getByRole('article')).toHaveCount(0);
      await results.getByRole('button', { name: 'Retry catalog' }).click();
    }
    await expect(results.getByRole('article')).toHaveCount(24, { timeout: 30000 });
    await expect(page.getByText('60 products found.', { exact: true })).toBeVisible();
    const pageOneTitle = await results.getByRole('heading').first().textContent();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText('Page 2 of 3', { exact: true })).toBeVisible();
    await expect(results.getByRole('heading').first()).not.toHaveText(pageOneTitle);
    assert(catalogRequests.some(params => params.get('gender') === gender && params.get('page') === '2'));

    const search = page.getByRole('textbox', { name: 'Search catalog' });
    await search.fill('day11-no-matching-product');
    await expect(results.getByText('No products match your search or filters.')).toBeVisible();
    await results.getByRole('button', { name: 'Clear Filters' }).click();
    await expect(results.getByRole('article')).toHaveCount(24);
    await expect(search).toHaveValue('');

    const store = mobile ? 'Amazon India' : 'Myntra';
    await page.getByRole('button', { name: store, exact: true }).click();
    await page.getByRole('button', { name: mobile ? 'Bottoms' : 'Dresses & Sets', exact: true }).click();
    await expect(results.getByRole('article')).toHaveCount(mobile ? 7 : 2);

    const terms = mobile ? ['c', 'chi', 'chino trousers'] : ['m', 'mi', 'midi'];
    const before = catalogRequests.length;
    for (const term of terms) await search.fill(term);
    await expect(results.getByRole('article')).toHaveCount(1);
    const searchRequests = catalogRequests.slice(before).filter(params => params.has('q'));
    assert.deepEqual(searchRequests.map(params => params.get('q')), [terms.at(-1)]);
    assert.equal(searchRequests[0].get('gender'), gender);
    assert.equal(searchRequests[0].get('platform'), mobile ? 'amazon' : 'myntra');
    assert.equal(searchRequests[0].get('slot'), mobile ? 'bottom' : 'dress');
    assert.equal(searchRequests[0].get('page'), '1');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.screenshot({ path: `${output}/${gender}-catalog.png` });

    const card = results.getByRole('article').first();
    const title = await card.getByRole('heading').textContent();
    const purchaseLink = await card.getByRole('link', { name: /^Buy / }).getAttribute('href');
    await card.getByRole('button', { name: /^Try on 3D Model:/ }).click();
    await expect(nav.getByRole('button', { name: '3D Studio' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText(`Active: ${gender}.glb (7 morphs)`)).toBeAttached({ timeout: 60000 });
    await expect(previewRegion.locator('canvas')).toBeVisible();
    if (mobile) await page.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
    await expect(page.getByRole('combobox', { name: `Silhouette for ${title}`, exact: true }))
      .toHaveValue(mobile ? 'trousers' : 'midi_dress');
    await expect(page.getByRole('link', { name: `Buy on ${store}: ${title} (opens in a new tab)` }))
      .toHaveAttribute('href', purchaseLink);
    if (mobile) await page.keyboard.press('Escape');
    await previewRegion.locator('canvas').screenshot({ path: `${output}/${gender}-try-on.png`, timeout: 45000 });
    if (!mobile) {
      await page.getByRole('button', { name: 'Share', exact: true }).click();
      assert.match(new URL(page.url()).searchParams.get('dress') || '', /^[0-9a-f-]{36}$/i);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('combobox', { name: `Silhouette for ${title}`, exact: true }))
        .toHaveValue('midi_dress', { timeout: 15000 });
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${gender}: API filters, debounce, pagination, empty state and ${title} try-on`);
  } finally {
    await page.close();
  }
}

try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const gender of ['female', 'male']) await checkCatalog(browser, gender);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
