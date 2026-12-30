import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

const viewports = [
  { width: 360, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

async function swipe(session, x, y, dx, dy) {
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx * step / 8, y: y + dy * step / 8 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function checkDrawer(dialog, viewport) {
  const bounds = await dialog.locator('.studio-mobile-drawer').boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1);
  const close = await dialog.getByRole('button', { name: 'Close drawer' }).boundingBox();
  assert.ok(close && close.width >= 44 && close.height >= 44);
  const scroll = dialog.locator('.panel-scroll');
  assert.ok(await scroll.evaluate(panel => panel.scrollWidth === panel.clientWidth));
  return scroll;
}

async function checkPhone(browser, url, viewport) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('canvas')).toBeVisible({ timeout: 30_000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    const header = page.getByRole('banner');
    const headerBounds = await header.boundingBox();
    const brandBounds = await header.getByRole('button', { name: /FitCheck/ }).boundingBox();
    assert.ok(brandBounds.y >= headerBounds.y && brandBounds.y + brandBounds.height <= headerBounds.y + headerBounds.height);

    const bodyTrigger = page.getByRole('button', { name: 'Body', exact: true });
    await bodyTrigger.tap();
    const body = page.getByRole('dialog', { name: 'Body Profile' });
    const bodyScroll = await checkDrawer(body, viewport);
    const height = body.getByRole('slider', { name: 'Height in centimeters' });
    const weight = body.getByRole('slider', { name: 'Weight in kilograms' });
    const weightField = body.getByRole('spinbutton', { name: 'Weight in kilograms' });
    const heightTrack = await height.boundingBox();
    assert.ok(heightTrack.height >= 44);
    const initialHeight = Number(await height.inputValue());
    await swipe(session, heightTrack.x + heightTrack.width / 2, heightTrack.y + heightTrack.height / 2, 45, 0);
    assert.ok(Number(await height.inputValue()) > initialHeight);
    assert.equal(await bodyScroll.evaluate(panel => panel.scrollTop), 0);

    const pageScroll = await page.evaluate(() => window.scrollY);
    const weightTrack = await weight.boundingBox();
    assert.ok(weightTrack.height >= 44);
    const initialWeight = await weight.inputValue();
    await swipe(session, weightTrack.x + weightTrack.width / 2, weightTrack.y + weightTrack.height / 2, 0, -150);
    await expect.poll(() => bodyScroll.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
    await expect(weight).toHaveValue(initialWeight);
    assert.equal(await page.evaluate(() => window.scrollY), pageScroll);

    await weight.scrollIntoViewIfNeeded();
    const visibleTrack = await weight.boundingBox();
    await page.touchscreen.tap(visibleTrack.x + visibleTrack.width - 2, visibleTrack.y + visibleTrack.height / 2);
    await expect(weightField).toHaveValue('150');
    await weight.press('ArrowLeft');
    await expect(weightField).toHaveValue('149');

    await weightField.selectText();
    await weightField.pressSequentially('72');
    await weightField.press('Enter');
    await expect(weight).toHaveValue('72');
    await weightField.fill('');
    await weightField.press('Enter');
    await expect(weightField).toHaveValue('72');

    await body.getByRole('button', { name: 'Fine-tune' }).tap();
    const waistField = body.getByRole('spinbutton', { name: 'Waist measurement in inches' });
    await waistField.selectText();
    await waistField.pressSequentially('34');
    await expect(waistField).toHaveValue('34');
    await waistField.press('Enter');
    await expect(body.getByText('Custom Measurements', { exact: true })).toBeVisible();
    await body.getByRole('button', { name: 'Close drawer' }).tap();
    await expect(bodyTrigger).toBeFocused();
    await bodyTrigger.tap();
    await expect(weight).toHaveValue('72');
    await page.touchscreen.tap(viewport.width / 2, 12);
    await expect(body).toBeHidden();

    await page.getByRole('button', { name: 'Outfit & Buy', exact: true }).tap();
    const outfit = page.getByRole('dialog', { name: 'Outfit and Buy' });
    const outfitScroll = await checkDrawer(outfit, viewport);
    const dress = outfit.getByRole('button', { name: 'Dress', exact: true });
    await dress.tap();
    await expect(dress).toHaveAttribute('aria-pressed', 'true');
    const outfitBounds = await outfitScroll.boundingBox();
    const close = outfit.getByRole('button', { name: 'Close drawer' });
    const closeY = (await close.boundingBox()).y;
    await swipe(session, outfitBounds.x + outfitBounds.width / 2, outfitBounds.y + outfitBounds.height - 45, 0, -240);
    await expect.poll(() => outfitScroll.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
    assert.equal((await close.boundingBox()).y, closeY);
    assert.equal(await page.evaluate(() => window.scrollY), pageScroll);
    await outfit.getByRole('button', { name: 'Swap Pieces' }).tap();
    await expect(outfit).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Every item pre-sized for your body' })).toBeVisible();
    assert.deepEqual(errors, []);
    console.log(`PASS ${viewport.width} × ${viewport.height}: drawer bounds, touch scrolling, sliders and outfit navigation`);
  } finally {
    await context.close();
  }
}

async function checkDesktop(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const height = page.getByRole('slider', { name: 'Height in centimeters' });
    await expect(height).toBeVisible();
    const track = await height.boundingBox();
    await height.click({ position: { x: track.width - 2, y: track.height / 2 } });
    await expect(height).toHaveValue('198');
    console.log('PASS 1280 × 800: desktop uses the native mouse slider');
  } finally {
    await page.close();
  }
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const viewport of viewports) await checkPhone(browser, url, viewport);
    await checkDesktop(browser, url);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
