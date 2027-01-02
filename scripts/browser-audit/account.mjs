import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const url = server.resolvedUrls.local[0];
const credentials = { email: `day13-${randomUUID()}@example.test`, password: randomUUID() };
const accountDialog = page => page.getByRole('dialog', { name: 'FitCheck account' });
const accountButton = page => page.getByRole('button', { name: 'Account', exact: true });
const isPrivateData = address => /^\/api\/(looks|profiles)(\/|$)/.test(new URL(address).pathname);

async function openAccount(page) {
  await accountButton(page).click();
  const dialog = accountDialog(page);
  await expect(dialog.getByRole('button', { name: 'Close account' })).toBeFocused();
  return dialog;
}

async function closeAccount(page) {
  await page.keyboard.press('Escape');
  await expect(accountDialog(page)).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
}

async function signIn(page, { register = false, login = credentials } = {}) {
  const dialog = await openAccount(page);
  if (register) {
    await dialog.getByRole('button', { name: 'Create an account' }).click();
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Day 13 Test Shopper');
  }
  await dialog.getByRole('textbox', { name: 'Email', exact: true }).fill(login.email);
  await dialog.getByLabel('Password', { exact: true }).fill(login.password);
  await dialog.getByRole('button', { name: register ? 'Create account' : 'Sign in', exact: true }).click();
  await expect(dialog.getByText('Profile and looks synced.', { exact: true })).toBeVisible({ timeout: 20000 });
  return dialog;
}

async function syncNow(page) {
  const dialog = await openAccount(page);
  await dialog.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(dialog.getByText('Profile and looks synced.', { exact: true })).toBeVisible({ timeout: 20000 });
  await closeAccount(page);
}

async function weight(page, mobile, next) {
  let surface = page;
  if (mobile) {
    await page.getByRole('button', { name: 'Body', exact: true }).click();
    surface = page.getByRole('dialog', { name: 'Body Profile' });
  }
  const input = surface.getByRole('spinbutton', { name: 'Weight in kilograms' });
  if (next !== undefined) {
    await input.fill(String(next));
    await input.press('Enter');
  }
  return { input, close: async () => { if (mobile) await page.keyboard.press('Escape'); } };
}

function trackErrors(page, errors) {
  page.on('pageerror', error => errors.push(error.message));
}

try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const errors = [];
    const desktop = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    trackErrors(desktop, errors);
    trackErrors(mobile, errors);
    await desktop.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await expect(desktop.getByText('Active: female.glb (7 morphs)')).toBeAttached({ timeout: 60000 });
    await desktop.setViewportSize({ width: 768, height: 900 });
    assert.equal(await desktop.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await desktop.setViewportSize({ width: 1360, height: 900 });
    const desktopSave = desktop.getByRole('button', { name: 'Save Look', exact: true });
    const guestLook = desktop.getByRole('button', { name: /Delete saved look .*62kg/ });
    await desktopSave.click();
    await expect(guestLook).toBeVisible();
    await openAccount(desktop);
    await closeAccount(desktop);

    const first = await signIn(desktop, { register: true });
    await first.getByRole('button', { name: 'Import browser looks' }).click();
    await expect(first.getByText('Browser looks added to your account sync.')).toBeVisible();
    await expect(first.getByText('Profile and looks synced.', { exact: true })).toBeVisible();
    await closeAccount(desktop);
    await desktop.getByRole('button', { name: 'Men', exact: true }).click();
    await expect(desktop.getByText('Active: male.glb (7 morphs)')).toBeAttached({ timeout: 60000 });
    await weight(desktop, false, 83);
    await desktopSave.click();
    await syncNow(desktop);

    await mobile.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const second = await signIn(mobile);
    await closeAccount(mobile);
    await expect(mobile.getByRole('button', { name: 'Men', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const restored = await weight(mobile, true);
    await expect(restored.input).toHaveValue('83');
    await restored.close();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const outage = route => route.fulfill({ status: 503, json: { error: 'Temporary test outage' } });
    await mobile.route(isPrivateData, outage);
    await (await weight(mobile, true, 91)).close();
    const outfit = mobile.getByRole('dialog', { name: 'Outfit and Buy' });
    const openOutfit = () => mobile.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
    await openOutfit();
    await expect(outfit.getByRole('button', { name: /Delete saved look .*83kg/ })).toBeVisible();
    await expect(outfit.getByRole('button', { name: /Delete saved look .*62kg/ })).toBeVisible();
    await outfit.getByRole('button', { name: 'Save Look', exact: true }).click();
    await expect(outfit.getByText('Waiting to sync')).toBeVisible();
    await mobile.keyboard.press('Escape');
    await openAccount(mobile);
    await expect(second.getByText(/Sync paused/)).toBeVisible();
    await closeAccount(mobile);

    await mobile.reload({ waitUntil: 'domcontentloaded' });
    const cached = await weight(mobile, true);
    await expect(cached.input).toHaveValue('91');
    await cached.close();
    await openOutfit();
    await expect(outfit.getByText('Waiting to sync')).toBeVisible();
    await mobile.keyboard.press('Escape');
    await mobile.unroute(isPrivateData, outage);
    await syncNow(mobile);
    await syncNow(desktop);
    await expect((await weight(desktop, false)).input).toHaveValue('91');
    const newLook = desktop.getByRole('button', { name: /Delete saved look .*91kg/ });
    await expect(newLook).toBeVisible();
    await newLook.click();
    await syncNow(desktop);
    await syncNow(mobile);
    await openOutfit();
    await expect(outfit.getByRole('button', { name: /Delete saved look .*91kg/ })).toHaveCount(0);
    await mobile.keyboard.press('Escape');

    const final = await openAccount(desktop);
    await final.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(final).toBeHidden();
    await expect(desktop.getByRole('button', { name: 'Women', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(guestLook).toBeVisible();
    await expect(desktop.getByRole('button', { name: /Delete saved look .*83kg/ })).toHaveCount(0);
    assert.equal(await desktop.evaluate(() => sessionStorage.getItem('fitcheck3d_account_session_v1')), null);
    await signIn(desktop, { register: true, login: { ...credentials, email: `day13-${randomUUID()}@example.test` } });
    await closeAccount(desktop);
    await expect(desktop.getByRole('button', { name: /Delete saved look/ })).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log('PASS registration, account isolation, guest import, cross-device profile and looks, offline recovery, and synced deletion');
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
