import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { SKIN_TONES } from '../../src/types/schema.js';

const output = 'reports/browser-audit/skin-tones';
await mkdir(output, { recursive: true });

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1430, height: 920 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });

    const bodyPanel = page.getByRole('heading', { name: 'Your Body Profile' })
      .locator('xpath=ancestor::aside[1]');
    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible({ timeout: 45_000 });

    async function capture(gender, tone, view) {
      const camera = page.getByRole('button', { name: view, exact: true });
      await camera.click();
      await expect(camera).toHaveAttribute('aria-pressed', 'true');
      await page.evaluate(() => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }));
      const pose = view === 'Side' ? 'side' : 'detail';
      await canvas.screenshot({ path: output + '/' + gender + '-' + tone.id + '-' + pose + '.png' });
    }

    for (const [button, gender] of [['Women', 'female'], ['Men', 'male']]) {
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(bodyPanel.getByText('Active: ' + gender + '.glb (7 morphs)'))
        .toBeAttached({ timeout: 45_000 });

      for (const tone of SKIN_TONES) {
        const swatch = bodyPanel.getByRole('button', { name: tone.label, exact: true });
        await swatch.click();
        await expect(swatch).toHaveAttribute('aria-pressed', 'true');
        await capture(gender, tone, 'Fit Close');
        if (tone === SKIN_TONES[0] || tone === SKIN_TONES.at(-1)) {
          await capture(gender, tone, 'Side');
        }
        console.log('Captured ' + gender + ' ' + tone.label);
      }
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
