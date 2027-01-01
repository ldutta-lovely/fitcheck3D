import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const stress = process.argv.includes('--stress');
const output = stress ? 'reports/browser-audit/day10' : 'reports/browser-audit/garments';
await mkdir(output, { recursive: true });
const garmentProfiles = [
  { id: 'kurta-palazzo', g: 'female', top: 'w-kurta-1', bot: 'w-palazzo-1', h: 160, w: 62 },
  { id: 'tee-skirt', g: 'female', top: 'w-tee-1', bot: 'w-skirt-1', h: 165, w: 70 },
  { id: 'midi-dress', g: 'female', mode: 'dress', dress: 'w-dress-1', h: 165, w: 70 },
  { id: 'anarkali', g: 'female', mode: 'dress', dress: 'w-anarkali-1', h: 167, w: 94 },
  { id: 'tee-trousers', g: 'male', top: 'm-otee-1', bot: 'm-trousers-1', h: 173, w: 62 },
  { id: 'shirt-jeans', g: 'male', top: 'm-shirt-1', bot: 'm-jeans-1', h: 175, w: 96 },
];
const edgeProfiles = ['female', 'male'].flatMap(g =>
  [122, 198].flatMap(h =>
    [35, 150].map(w => ({ id: `${g}-${h}-${w}`, g, h, w }))));
const profiles = stress ? edgeProfiles : garmentProfiles;
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1430, height: 920 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.text().includes('Catalog outfit generation failed')) errors.push(message.text());
    });
    for (const { id, ...profile } of profiles) {
      const target = new URL(server.resolvedUrls.local[0]);
      target.search = new URLSearchParams(profile).toString();
      await page.goto(target.href, { waitUntil: 'domcontentloaded' });
      const canvas = page.locator('canvas').first();
      await expect(page.getByText('Active: ' + profile.g + '.glb (7 morphs)')).toBeAttached({ timeout: 45_000 });
      await expect(page.getByRole('slider', { name: 'Height', exact: true })).toHaveValue(String(profile.h));
      await expect(page.getByRole('slider', { name: 'Weight in kilograms' })).toHaveValue(String(profile.w));
      await expect(canvas).toBeVisible();
      for (const pose of ['Front', 'Side', 'Back']) {
        const button = page.getByRole('button', { name: pose, exact: true });
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await page.evaluate(() => new Promise(resolve => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }));
        await canvas.screenshot({ path: output + '/' + id + '-' + pose.toLowerCase() + '.png', timeout: 45_000 });
      }
      console.log('Captured ' + id);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve, reject) => {
    server.httpServer.close(error => error ? reject(error) : resolve());
  });
}
