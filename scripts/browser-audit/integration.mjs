import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, expect as playwrightExpect } from '@playwright/test';
import { productMetadata, rasterFixture, startBackendPreview } from './backend-preview.mjs';

const expect = playwrightExpect.configure({ timeout: 15000 });
const female = {
  gender: 'female', heightCm: 160, weightKg: 62, chest: 95, waist: 79, hip: 100,
  retailer: 'Myntra', platform: 'myntra', query: 'Block-Print Straight Cotton Kurta', fit: 'Relaxed',
  imported: {
    url: 'https://www.myntra.com/palazzos/libas/sage-palazzo/999/buy',
    title: 'Libas Women Sage Printed Palazzo', brand: 'Libas', price: 749,
    image: 'https://cdn.myntassets.com/day15-palazzo.png', style: 'palazzo',
  },
};
const male = {
  gender: 'male', heightCm: 173, weightKg: 74, chest: 103, waist: 85, hip: 100,
  retailer: 'Amazon India', platform: 'amazon', query: 'Heavyweight Oversized Boxy Tee', fit: 'Oversized',
  imported: {
    url: 'https://www.ajio.com/snitch-men-navy-chino-trousers/p/99990002_navy',
    title: 'Snitch Men Navy Chino Trousers', brand: 'Snitch', price: 1129,
    image: 'https://images.ajio.com/day15-trousers.png', style: 'trousers',
  },
};
const products = [female.imported, male.imported];
const credentials = { email: `day15-${randomUUID()}@example.test`, password: randomUUID() };
const fixture = await startBackendPreview({
  backendEnv: { CUELINKS_PID: 'DAY15_PARTNER', AMAZON_TAG: 'day15-test-21' },
  fetchImpl: async input => {
    const url = String(input);
    if (products.some(product => product.image === url)) {
      return new Response(rasterFixture, { headers: { 'Content-Type': 'image/png' } });
    }
    const product = products.find(entry => entry.url === url);
    return product ? productMetadata(product) : new Response('', { status: 503 });
  },
});

const primary = page => page.getByRole('navigation', { name: 'Primary navigation' });
const go = (page, name) => primary(page).getByRole('button', { name, exact: true }).click();
const account = page => page.getByRole('dialog', { name: 'FitCheck account' });
const outfit = page => page.getByRole('dialog', { name: 'Outfit and Buy' });
const openOutfit = page => page.getByRole('button', { name: 'Outfit & Buy', exact: true }).click();
const closeDialog = page => page.keyboard.press('Escape');
const chart = surface => surface.getByRole('region', { name: 'Size recommendation' });
const save = surface => surface.getByRole('button', { name: 'Save Look', exact: true }).click();
const titleInput = surface => surface.getByRole('textbox', { name: 'Product title', exact: true });

async function signIn(page, register = false) {
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const dialog = account(page);
  if (register) {
    await dialog.getByRole('button', { name: 'Create an account' }).click();
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Day 15 Test Shopper');
  }
  await dialog.getByRole('textbox', { name: 'Email', exact: true }).fill(credentials.email);
  await dialog.getByLabel('Password', { exact: true }).fill(credentials.password);
  await dialog.getByRole('button', { name: register ? 'Create account' : 'Sign in', exact: true }).click();
  await expect(dialog.getByText('Profile and looks synced.', { exact: true })).toBeVisible();
  await closeDialog(page);
}

async function sync(page) {
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await account(page).getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(account(page).getByText('Profile and looks synced.', { exact: true })).toBeVisible();
  await closeDialog(page);
}

async function verifyAvatar(page, gender) {
  const native = page.getByText(`Active: ${gender}.glb (7 morphs)`);
  const preview = page.getByRole('region', { name: '3D fitting preview' });
  const retry = preview.getByRole('button', { name: 'Try again', exact: true });
  await expect(native.or(retry).first()).toBeAttached({ timeout: 60000 });
  if (await retry.isVisible()) {
    await retry.click();
    await expect(native).toBeAttached({ timeout: 60000 });
  }
  await expect(preview.locator('canvas')).toBeVisible();
}

async function match(profile, { brand, sizeChartBrand, slot, style }, fit = 'regular') {
  const response = await fetch(`${fixture.api}/api/size-charts/match`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gender: profile.gender, chestCm: profile.chest, waistCm: profile.waist,
      hipCm: profile.hip, brand: sizeChartBrand || brand, slot, style, fitPref: fit.toLowerCase() }),
  });
  assert.equal(response.status, 200);
  return (await response.json()).match;
}

async function catalogPage(page, gender, pageNumber, action) {
  const response = page.waitForResponse(candidate => {
    const { pathname, searchParams } = new URL(candidate.url());
    return pathname === '/api/catalog' && searchParams.get('gender') === gender && searchParams.get('page') === String(pageNumber);
  });
  await action();
  const received = await response;
  assert.equal(received.status(), 200);
  const { items, pagination } = await received.json();
  const cards = page.getByRole('region', { name: 'Catalog results' }).getByRole('article');
  await expect(cards.getByRole('heading')).toHaveText(items.map(item => item.title));
  assert.equal(pagination.total, 60);
  return items;
}

async function tryCatalogTop(page, profile) {
  const all = await catalogPage(page, profile.gender, 1, () => go(page, 'Catalog'));
  for (const number of [2, 3]) {
    all.push(...await catalogPage(page, profile.gender, number, () => page.getByRole('button', { name: 'Next page' }).click()));
  }
  assert.equal(new Set(all.map(item => item.id)).size, 60);
  assert.equal(all.length, 60);
  for (const platform of ['myntra', 'amazon', 'flipkart', 'meesho']) {
    assert.equal(all.filter(item => item.platform === platform).length, 15);
  }
  const candidate = all.find(item => item.platform === profile.platform && item.title.includes(profile.query));
  assert(candidate);
  const rec = await match(profile, candidate);
  await page.getByRole('button', { name: profile.retailer, exact: true }).click();
  await page.getByRole('button', { name: /Tops &/ }).click();
  const search = page.getByRole('textbox', { name: 'Search catalog' });
  await search.fill(profile.query);
  const card = page.getByRole('region', { name: 'Catalog results' }).getByRole('article');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading')).toHaveText(candidate.title);
  await expect(card.getByText(`Est. size: ${rec.size}`, { exact: true })).toBeVisible();
  const purchaseUrl = await card.getByRole('link', { name: /^Buy / }).getAttribute('href');
  assert.equal(purchaseUrl, candidate.affiliateUrl);
  await card.getByRole('button', { name: /^Try on 3D Model:/ }).click();
  await verifyAvatar(page, profile.gender);
  console.log(`PASS ${profile.gender} catalog: 60 products across all three pages, store and category filters, and sizing`);
  return { ...candidate, purchaseUrl };
}

async function pasteBottom(page, profile) {
  const imported = profile.imported;
  await go(page, 'Paste Link');
  await page.getByRole('textbox', { name: 'Product URL' }).fill(imported.url);
  await page.getByRole('button', { name: 'Convert & Preview', exact: true }).click();
  const region = page.getByRole('region', { name: 'Product preview' });
  await expect(titleInput(region)).toHaveValue(imported.title);
  await expect(region.getByText(imported.brand, { exact: true })).toBeVisible();
  await expect(region.getByText(`₹${imported.price.toLocaleString('en-IN')}`, { exact: true })).toBeVisible();
  await expect.poll(() => region.getByRole('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  const rec = await match(profile, { ...imported, slot: 'bottom' }, profile.fit);
  await expect(region.getByText(rec.size, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Put on My 3D Model', exact: true }).click();
  return rec;
}

function topPurchaseLink(surface, profile, top) {
  return surface.getByRole('link', { name: `Buy on ${profile.retailer}: ${top.title} (opens in a new tab)` });
}

async function checkLook(surface, profile, top, lowerRec) {
  await expect(surface.getByRole('combobox', { name: `Silhouette for ${top.title}` })).toHaveValue(top.style);
  await expect(surface.getByRole('combobox', { name: `Silhouette for ${profile.imported.title}` })).toHaveValue(profile.imported.style);
  const recommendation = chart(surface);
  await recommendation.getByRole('button', { name: /^Top:/ }).click();
  await expect(recommendation.getByText(`${top.sizeChartBrand || top.brand} size chart`, { exact: true })).toBeVisible();
  await expect(recommendation.getByRole('status').getByText('L', { exact: true })).toBeVisible();
  await recommendation.getByRole('button', { name: /^Bottom:/ }).click();
  await expect(recommendation.getByText(`${lowerRec.brand} size chart`, { exact: true })).toBeVisible();
  await expect(recommendation.getByRole('status').getByText(lowerRec.size, { exact: true })).toBeVisible();
  await expect(surface.getByRole('button', { name: profile.fit, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(topPurchaseLink(surface, profile, top)).toHaveAttribute('href', top.purchaseUrl);
}

async function setMaleMeasurements(page) {
  await page.getByRole('button', { name: 'Men', exact: true }).click();
  await verifyAvatar(page, 'male');
  await page.getByRole('button', { name: 'Body', exact: true }).click();
  const body = page.getByRole('dialog', { name: 'Body Profile' });
  await body.getByRole('button', { name: 'ft / kg', exact: true }).click();
  await body.getByRole('button', { name: 'Fine-tune', exact: true }).click();
  for (const [name, value] of [
    ['Weight in kilograms', male.weightKg], ['Chest measurement in cm', male.chest],
    ['Waist measurement in cm', male.waist], ['Hip measurement in cm', male.hip],
  ]) {
    const input = body.getByRole('spinbutton', { name, exact: true });
    await input.fill(String(value));
    await input.press('Enter');
  }
  await closeDialog(page);
}

try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    const privateDataInPublicRequests = [];
    const pasteBodies = [];
    for (const page of [desktop, mobile]) {
      page.setDefaultTimeout(30000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.text().includes('Catalog outfit generation failed')) errors.push(message.text());
      });
      page.on('request', request => {
        const url = new URL(request.url());
        if (['/api/catalog', '/api/size-charts'].includes(url.pathname)) {
          if (['chestCm', 'waistCm', 'hipCm', 'heightCm', 'weightKg'].some(key => url.searchParams.has(key))) {
            privateDataInPublicRequests.push(url.pathname);
          }
        }
        if (url.pathname === '/api/parse-url') pasteBodies.push(request.postDataJSON());
      });
    }
    await desktop.addInitScript(profile => {
      localStorage.setItem('fitcheck3d_body_profile_v1', JSON.stringify(profile));
    }, { gender: 'female', heightCm: female.heightCm, weightKg: female.weightKg, customMeasurements: {
      chest: female.chest, waist: female.waist, hip: female.hip,
    } });
    await desktop.goto(fixture.origin, { waitUntil: 'domcontentloaded' });
    await verifyAvatar(desktop, 'female');
    await signIn(desktop, true);
    const top = await tryCatalogTop(desktop, female);
    await desktop.getByRole('button', { name: female.fit, exact: true }).click();
    await expect(chart(desktop).getByRole('status').getByText('L', { exact: true })).toBeVisible();
    const swatch = `Indigo Navy for ${top.title}`;
    await desktop.getByRole('button', { name: swatch, exact: true }).click();
    const lowerRec = await pasteBottom(desktop, female);
    await checkLook(desktop, female, top, lowerRec);
    await save(desktop);
    await sync(desktop);
    await go(desktop, 'Paste Link');

    await mobile.goto(fixture.origin, { waitUntil: 'domcontentloaded' });
    await signIn(mobile);
    await openOutfit(mobile);
    const allowCatalogDetail = Promise.withResolvers();
    await mobile.route(url => url.pathname === `/api/catalog/${top.id}`, async route => {
      await allowCatalogDetail.promise;
      await route.continue();
    });
    try {
      await outfit(mobile).getByRole('button', { name: /^(?!Delete).*62kg.*Block-Print/ }).click();
      await expect(outfit(mobile)).toBeHidden();
      await openOutfit(mobile);
      await expect(topPurchaseLink(outfit(mobile), female, top)).toHaveAttribute('href', top.productUrl);
    } finally {
      allowCatalogDetail.resolve();
    }
    await expect(outfit(mobile).getByRole('button', { name: swatch, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await checkLook(outfit(mobile), female, top, lowerRec);
    await closeDialog(mobile);
    console.log('PASS female look: pasted palazzo and catalog top restored in a fresh mobile session');

    await setMaleMeasurements(mobile);
    await openOutfit(mobile);
    await outfit(mobile).getByRole('button', { name: 'Regular', exact: true }).click();
    await closeDialog(mobile);
    const maleTop = await tryCatalogTop(mobile, male);
    await openOutfit(mobile);
    await outfit(mobile).getByRole('button', { name: male.fit, exact: true }).click();
    await expect(chart(outfit(mobile)).getByRole('status').getByText('L', { exact: true })).toBeVisible();
    await closeDialog(mobile);
    const maleLower = await pasteBottom(mobile, male);
    await openOutfit(mobile);
    await checkLook(outfit(mobile), male, maleTop, maleLower);
    await save(outfit(mobile));
    await closeDialog(mobile);
    await sync(mobile);
    await go(mobile, 'Paste Link');

    await sync(desktop);
    await go(desktop, '3D Studio');
    await desktop.getByRole('button', { name: /^(?!Delete).*74kg/ }).click();
    await verifyAvatar(desktop, 'male');
    await checkLook(desktop, male, maleTop, maleLower);
    await desktop.getByRole('button', { name: /^Delete saved look .*74kg/ }).click();
    await sync(desktop);
    await go(desktop, 'Paste Link');
    await sync(mobile);
    await go(mobile, '3D Studio');
    await openOutfit(mobile);
    await expect(outfit(mobile).getByRole('button', { name: /^Delete saved look .*74kg/ })).toHaveCount(0);
    await expect(outfit(mobile).getByRole('button', { name: /^Delete saved look .*62kg/ })).toHaveCount(1);
    assert.deepEqual(privateDataInPublicRequests, []);
    assert.deepEqual(pasteBodies, [female, male].map(profile => ({ url: profile.imported.url, fallbackGender: profile.gender })));
    assert.deepEqual(errors, []);
    console.log('PASS male look: imported trousers and catalog tee restored on desktop, then deleted across both sessions');
  } finally {
    await browser.close();
  }
} finally {
  await fixture.close();
}
