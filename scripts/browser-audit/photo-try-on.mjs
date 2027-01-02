import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { rasterFixture, startBackendPreview } from './backend-preview.mjs';

const server = await startBackendPreview({});
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const [width, gender] of [[1360, 'female'], [360, 'male']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const writes = [];
      page.on('request', request => {
        if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/api/tryon')) writes.push(request.url());
      });
      await page.goto(server.origin + '?g=' + gender);
      const mode = page.getByRole('group', { name: 'Preview mode' });
      await mode.getByRole('button', { name: 'AI Photo Try-On' }).press('Enter');
      const panel = page.getByRole('region', { name: 'AI Photo Try-On' });
      await expect.poll(() => panel.getByRole('img', { name: /body reference/ }).evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      await panel.getByRole('combobox', { name: 'Garment' }).selectOption('bottom');
      const upload = panel.getByLabel('Upload garment photo');
      await upload.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid') });
      await expect(panel.getByRole('alert')).toContainText('Choose a JPEG');
      await upload.setInputFiles({ name: 'fabric.png', mimeType: 'image/png', buffer: rasterFixture });
      await expect(panel.getByRole('img', { name: 'Garment photo', exact: true })).toBeVisible();
      const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')]
        .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
        .map(element => [element.tagName, element.className]).slice(0, 10));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify(overflow));
      await mode.getByRole('button', { name: '3D Studio' }).click();
      await expect(page.getByRole('region', { name: '3D fitting preview' })).toBeVisible();
      await mode.getByRole('button', { name: 'AI Photo Try-On' }).click();
      await expect(panel.getByRole('img', { name: 'Garment photo', exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'Remove photo' }).click();
      await expect(panel.getByRole('img', { name: 'Garment photo', exact: true })).toHaveCount(0);
      assert.deepEqual(writes, []);
      await page.close();
      console.log(`PASS photo try-on controls at ${width}px (${gender})`);
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
