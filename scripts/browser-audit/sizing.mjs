import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const output = 'reports/browser-audit/day12';
await mkdir(output, { recursive: true });
const backend = process.env.FITCHECK_CATALOG_PROXY_TARGET || 'http://127.0.0.1:4000';
const isChartRequest = url => new URL(url).pathname === '/api/size-charts';

async function backendMatch(profile, fitPref, item = profile.top) {
  const response = await fetch(new URL('/api/size-charts/match', backend), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...item, gender: profile.gender, fitPref,
      chestCm: profile.chest, waistCm: profile.waist, hipCm: profile.hip,
    }),
  });
  assert.equal(response.status, 200);
  return (await response.json()).match;
}

const profiles = [
  {
    gender: 'female', heightCm: 160, weightKg: 62, chest: 95, waist: 79, hip: 100,
    top: { brand: 'Anouk', slot: 'top', style: 'kurta' },
    bottom: { brand: 'Libas', slot: 'bottom', style: 'palazzo' },
    fit: 'relaxed', bottomChart: 'Libas',
  },
  {
    gender: 'male', heightCm: 173, weightKg: 74, chest: 103, waist: 85, hip: 100,
    top: { brand: 'Snitch', slot: 'top', style: 'oversized_tee' },
    bottom: { brand: 'Jack & Jones', slot: 'bottom', style: 'trousers' },
    fit: 'oversized', bottomChart: 'Standard',
  },
];

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = server.resolvedUrls.local[0];

async function checkSizing(browser, profile) {
  const { gender, heightCm, weightKg, chest, waist, hip, top, bottom, fit, bottomChart } = profile;
  const mobile = gender === 'male';
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 900 } });
  const errors = [];
  const chartRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/size-charts')) chartRequests.push({ url, method: request.method() });
  });
  await page.addInitScript(body => localStorage.setItem('fitcheck3d_body_profile_v1', JSON.stringify(body)), {
    gender, heightCm, weightKg, fitPref: 'regular', customMeasurements: { chest, waist, hip },
  });

  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const canvas = page.getByRole('region', { name: '3D fitting preview' }).locator('canvas');
    await expect(page.getByText(`Active: ${gender}.glb (7 morphs)`)).toBeAttached({ timeout: 60000 });
    await expect(canvas).toBeVisible();
    if (mobile) await page.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
    const area = mobile ? page.getByRole('dialog', { name: 'Outfit and Buy' }) : page;
    const recommendation = area.getByRole('region', { name: 'Size recommendation' });
    const summary = recommendation.getByText(`${top.brand} size chart`, { exact: true });
    const regular = await backendMatch(profile, 'regular');
    const looser = await backendMatch(profile, fit);
    assert.equal(regular.size, 'M');
    assert.equal(looser.size, 'L');
    await expect(summary).toBeVisible({ timeout: 15000 });
    const sizeResult = recommendation.getByRole('status');
    await expect(sizeResult.getByText(regular.size, { exact: true })).toBeVisible();

    await summary.focus();
    await summary.press('Space');
    const table = recommendation.getByRole('table', { name: 'Body measurements in cm' });
    await expect(table.getByRole('rowheader', { name: 'M', exact: true })).toBeVisible();
    if (mobile) {
      await summary.press('Tab');
      await expect(recommendation.getByRole('link', { name: /^Retailer size guide/ })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(summary).toBeFocused();
    }
    await recommendation.screenshot({ path: `${output}/${gender}-chart.png` });
    await summary.click();

    await area.getByRole('button', { name: new RegExp(`^${fit}$`, 'i') }).click();
    await expect(sizeResult.getByText(looser.size, { exact: true })).toBeVisible();
    await area.getByRole('button', { name: 'Regular', exact: true }).click();
    await recommendation.getByRole('button', { name: /^Bottom:/ }).click();
    const bottomMatch = await backendMatch(profile, 'regular', bottom);
    await expect(recommendation.getByText(`${bottomChart} size chart`, { exact: true })).toBeVisible();
    await expect(sizeResult.getByText(bottomMatch.size, { exact: true })).toBeVisible();
    await recommendation.getByRole('button', { name: /^Top:/ }).click();

    if (!mobile) {
      await page.getByRole('button', { name: 'ft / kg', exact: true }).click();
      await page.getByRole('button', { name: 'Fine-tune', exact: true }).click();
      const bust = page.getByRole('spinbutton', { name: 'Bust measurement in cm' });
      await bust.fill('138');
      await bust.press('Enter');
      await expect(sizeResult).toHaveText('No matching size');
      await expect(recommendation.getByText('Outside chart', { exact: true })).toBeVisible();
      await bust.fill(String(chest));
      await bust.press('Enter');

      const nav = page.getByRole('navigation', { name: 'Primary navigation' });
      await nav.getByRole('button', { name: 'Catalog', exact: true }).click();
      await page.getByRole('button', { name: 'Myntra', exact: true }).click();
      await page.getByRole('button', { name: 'Dresses & Sets', exact: true }).click();
      await page.getByRole('textbox', { name: 'Search catalog' }).fill('midi');
      const cards = page.getByRole('region', { name: 'Catalog results' }).getByRole('article');
      await expect(cards).toHaveCount(1, { timeout: 15000 });
      const dressMatch = await backendMatch(profile, 'regular', { brand: 'H&M', slot: 'dress', style: 'midi_dress' });
      await expect(cards.getByText(`Est. size: ${dressMatch.size}`, { exact: true })).toBeVisible();
      await cards.getByRole('button', { name: /^Try on 3D Model:/ }).click();
      await expect(recommendation.getByText('H&M size chart', { exact: true })).toBeVisible();
      await expect(sizeResult.getByText(dressMatch.size, { exact: true })).toBeVisible();
      await expect(canvas).toBeVisible();
    }

    assert.equal(chartRequests.length, 1);
    assert.equal(chartRequests[0].method, 'GET');
    assert.deepEqual(Array.from(chartRequests[0].url.searchParams), [['gender', gender]]);
    if (mobile) {
      await page.route(isChartRequest, route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
      const failed = page.waitForResponse(response => isChartRequest(response.url()) && response.status() === 503);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await failed;
      await page.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
      await expect(recommendation.getByText('Generic size guide', { exact: true })).toBeVisible();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${gender}: ${top.brand} ${regular.size} → ${looser.size} (${fit}), ${bottomChart} ${bottomMatch.size}`);
  } finally {
    await page.close();
  }
}

try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const profile of profiles) await checkSizing(browser, profile);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
