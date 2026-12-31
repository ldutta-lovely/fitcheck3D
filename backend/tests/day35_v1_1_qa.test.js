import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createBackupScheduler, createDatabaseBackup } from '../src/db/backup.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
  'hex'
);

test('Day 35 (v1.1 QA): Full v1.1 flow & security audit (Advisor -> Multi-Currency -> VTON Webhook -> CDN -> Scheduled Backup)', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fitcheck-day35-v11-'));
  const webhookSecret = 'day35-v11-webhook-signing-secret-32chars';
  const partnerKey = 'day35-v11-partner-console-key-32ch';
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'day35-live-vton-key',
    TRYON_WEBHOOK_SECRET: webhookSecret,
    CDN_ASSET_BASE_URL: 'https://cdn.fitcheck3d.app',
    CURRENCY_RATES_JSON: JSON.stringify({ USD: 0.012, EUR: 0.011, GBP: 0.0095, AED: 0.044 }),
    PARTNER_CONSOLE_KEY: partnerKey,
    BACKUP_DIR: tempDir,
  });

  const backupScheduler = createBackupScheduler({
    intervalMs: 60_000,
    backupFn: () =>
      createDatabaseBackup({
        backupDir: tempDir,
        retentionDays: 14,
        snapshotProvider: async () => ({
          catalog_items: [{ id: 'cat-1' }],
        }),
      }),
  });

  const mockFetch = async (url) => {
    if (String(url).startsWith('https://assets.fashn.example/render.png')) {
      return new Response(VALID_PNG_BYTES, { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    return new Response('<html><head><title>USD Tee - Amazon.in</title><script type="application/ld+json">{"@type":"Product","name":"Cotton Tee","brand":"H&M","offers":{"price":"20.00","priceCurrency":"USD"}}</script></head></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
  };

  const app = createApp({ store, env, fetchImpl: mockFetch, backupScheduler });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Check v1.1 API index
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootJson = await rootRes.json();
    assert.equal(rootJson.version, '1.1.0');
    assert.equal(rootJson.roadmapDay, 35);

    // 2. Advisor suggests festive outfit combinations & affiliate catalog items
    const advRes = await fetch(`${baseUrl}/api/advisor/colors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseColor: 'terracotta',
        skinToneId: 'wheatish',
        gender: 'female',
        slot: 'top',
        occasion: 'festive',
      }),
    });
    assert.equal(advRes.status, 200);
    const advBody = await advRes.json();
    assert.ok(advBody.matchingCatalogItems.length > 0);
    const chosenItem = advBody.matchingCatalogItems[0];

    // 3. Inspect catalog item localized in USD + parse USD retailer page with opt-in FX
    const catUsdRes = await fetch(`${baseUrl}/api/catalog/${chosenItem.id}?currency=USD`);
    assert.equal(catUsdRes.status, 200);
    const catUsd = await catUsdRes.json();
    assert.equal(catUsd.item.displayCurrency, 'USD');
    assert.ok(catUsd.item.displayPrice > 0);

    const parsedFxRes = await fetch(`${baseUrl}/api/parse-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.amazon.in/cotton-tee/dp/B0V11FX99',
        convertCurrency: true,
        targetCurrency: 'USD',
      }),
    });
    assert.equal(parsedFxRes.status, 200);
    const parsedFx = await parsedFxRes.json();
    assert.equal(parsedFx.item.price, Math.round(20 / 0.012));
    assert.equal(parsedFx.item.displayCurrency, 'USD');

    // 4. Async VTON job completes via HMAC-signed webhook + serves CORS-enabled immutable asset
    const queuedJob = await store.createTryonJob({
      provider: 'fashn',
      providerJobId: 'fashn_e2e_v11',
      status: 'processing',
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'bottom',
      productUrl: chosenItem.affiliateUrl,
      reservedCostInr: 6,
      usageKey: 'ip:e2e_anon_key',
    });

    const webhookPayload = JSON.stringify({
      id: 'fashn_e2e_v11',
      status: 'completed',
      output: ['https://assets.fashn.example/render.png'],
    });
    const sig = `sha256=${crypto.createHmac('sha256', webhookSecret).update(webhookPayload, 'utf8').digest('hex')}`;
    const hookRes = await fetch(`${baseUrl}/api/tryon/webhook/fashn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Signature': sig },
      body: webhookPayload,
    });
    assert.equal(hookRes.status, 200);
    const hookBody = await hookRes.json();
    assert.equal(hookBody.job.id, queuedJob.id);
    assert.ok(hookBody.job.storageKey);

    const assetRes = await fetch(`${baseUrl}/api/tryon/assets/${hookBody.job.storageKey}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('cross-origin-resource-policy'), 'cross-origin');

    // 5. Security audit checks on v1.1 routes
    const unauthBackup = await fetch(`${baseUrl}/api/partner/backups/run`, { method: 'POST' });
    assert.equal(unauthBackup.status, 401);

    const nullByteAdvisor = await fetch(`${baseUrl}/api/advisor/colors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseColor: '#1e3a5f\0' }),
    });
    assert.equal(nullByteAdvisor.status, 400);

    // 6. Trigger & verify manual backup via Partner Console
    const runBackupRes = await fetch(`${baseUrl}/api/partner/backups/run`, {
      method: 'POST',
      headers: { 'X-Partner-Key': partnerKey },
    });
    assert.equal(runBackupRes.status, 200);
    const runBackupBody = await runBackupRes.json();
    assert.equal(runBackupBody.ok, true);
    assert.equal(runBackupBody.backup.verified, true);
  } finally {
    backupScheduler.stop();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
