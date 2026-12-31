import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const viewport = { width: 1120, height: 800 };

async function checkStartup(browser, url) {
  const page = await browser.newPage({ viewport });
  const releaseEntry = Promise.withResolvers();
  try {
    await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
      await releaseEntry.promise;
      await route.abort();
    }, { times: 1 });
    await page.goto(url, { waitUntil: 'commit', timeout: 60_000 });
    await expect(page.getByText('Preparing your virtual fitting room...')).toBeVisible({ timeout: 30_000 });

    releaseEntry.resolve();
    await expect(page.getByRole('alert')).toHaveText(/fitting room could not start/);
    await page.getByRole('button', { name: 'Reload page' }).click();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#fitcheck-startup')).toHaveCount(0);
    console.log('PASS: startup shows loading, reports a failed app download, and recovers on reload');
  } finally {
    releaseEntry.resolve();
    await page.close();
  }
}

async function checkStudio(browser, url) {
  const page = await browser.newPage({ viewport });
  const releaseCatalog = Promise.withResolvers();
  const releaseModel = Promise.withResolvers();
  let modelRequests = 0;

  try {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type === 'webgl2' && !window.fitcheckTestWebGL) return null;
        return getContext.call(this, type, ...args);
      };
    });
    await page.route(/\/assets\/CatalogView-[^/]+\.js$/, async (route) => {
      await releaseCatalog.promise;
      await route.abort();
    });
    await page.route(/\/assets\/PartnerModal-[^/]+\.js$/, (route) => route.abort());
    await page.route('**/models/female.glb', async (route) => {
      assert.equal(route.request().method(), 'GET');
      modelRequests++;
      if (modelRequests === 1) {
        await releaseModel.promise;
        await route.fulfill({ status: 503 });
      } else if (modelRequests === 2) {
        await route.fulfill({ contentType: 'text/html', body: '<p>Fallback page</p>' });
      } else {
        await route.continue();
      }
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    const preview = page.getByRole('region', { name: '3D fitting preview' });
    const gpuError = preview.getByRole('heading', { name: '3D view is unavailable' });
    const retryPreview = preview.getByRole('button', { name: 'Retry 3D preview' });
    await expect(gpuError).toBeVisible();
    await expect(preview.locator('canvas')).toHaveCount(0);
    await retryPreview.click();
    await expect(gpuError).toBeVisible();
    assert.equal(modelRequests, 0);

    await nav.getByRole('button', { name: 'Catalog' }).click();
    await expect(page.getByRole('status', { name: 'Loading view' })).toBeVisible();
    releaseCatalog.resolve();
    await expect(page.getByRole('heading', { name: "The catalog didn't load" })).toBeVisible();
    await expect(nav).toBeVisible();
    await page.getByRole('button', { name: 'Back to fitting room' }).click();
    await expect(gpuError).toBeVisible();
    await nav.getByRole('button', { name: 'Paste Link' }).click();
    await expect(page.getByRole('textbox', { name: 'Product URL' })).toBeVisible();

    const partner = page.getByRole('button', { name: 'Partner Console', exact: true });
    await partner.press('Enter');
    const partnerError = page.getByRole('dialog', { name: 'Partner Console unavailable' });
    await expect(partnerError.getByRole('heading', { name: "The Partner Console didn't load" })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(partnerError).toBeHidden();
    await expect(partner).toBeFocused();
    console.log('PASS: WebGL fallback leaves navigation available, and failed lazy views recover in place');

    await nav.getByRole('button', { name: '3D Studio' }).click();
    await expect(gpuError).toBeVisible();
    const weight = page.getByRole('spinbutton', { name: 'Weight in kilograms' });
    await weight.fill('72');
    await weight.press('Enter');
    await page.evaluate(() => { window.fitcheckTestWebGL = true; });
    await retryPreview.click();
    await expect(gpuError).toBeHidden();

    const canvas = preview.locator('canvas');
    const loading = preview.getByRole('status').filter({ hasText: 'Loading avatar' });
    const modelError = preview.getByRole('heading', { name: "The avatar didn't load." });
    const retryAvatar = preview.getByRole('button', { name: 'Try again' });
    await expect(loading).toBeVisible();
    await expect(canvas).toBeVisible();
    await preview.getByRole('button', { name: 'Side', exact: true }).click();
    await expect(preview.getByRole('button', { name: 'Side', exact: true })).toHaveAttribute('aria-pressed', 'true');
    releaseModel.resolve();
    await expect(modelError).toBeVisible();
    await expect(canvas).toBeVisible();
    await retryAvatar.click();
    await expect.poll(() => modelRequests).toBe(2);
    await expect(modelError).toBeVisible();
    await retryAvatar.click();
    const loaded = page.getByText(/Active: female\.glb/);
    await expect(loaded).toBeVisible({ timeout: 60_000 });
    await expect(modelError).toBeHidden();
    await expect(loading).toBeHidden();
    await expect(weight).toHaveValue('72');
    assert.equal(modelRequests, 3);
    console.log('PASS: the preview works during loading, survives HTTP and HTML failures, and retries the real GLB');

    await canvas.evaluate((element) => element.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    const paused = preview.getByRole('heading', { name: '3D preview is paused' });
    await expect(paused).toBeVisible();
    await retryPreview.click();
    await expect(paused).toBeHidden();
    await expect(canvas).toBeVisible();
    await expect(loaded).toBeVisible();
    await expect(weight).toHaveValue('72');
    assert.equal(modelRequests, 3);
    console.log('PASS: recovering from WebGL context loss reuses the loaded GLB and preserves measurements');
  } finally {
    releaseCatalog.resolve();
    releaseModel.resolve();
    await page.close();
  }
}

const server = await preview({ preview: { host: '127.0.0.1', open: false } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const url = server.resolvedUrls.local[0];
    await checkStartup(browser, url);
    await checkStudio(browser, url);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
