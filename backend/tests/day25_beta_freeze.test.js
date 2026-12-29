import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

async function pollUntilDone(baseUrl, pollUrl, headers = {}) {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${baseUrl}${pollUrl}`, { headers });
    assert.equal(res.status, 200);
    const body = await res.json();
    if (body.job.status === 'completed' || body.job.status === 'failed') {
      return body.job;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Polling timed out for ${pollUrl}`);
}

test('Day 25 Beta Freeze QA: Compliance -> Network Verification -> Catalog -> Try-On -> Click -> Partner Console E2E', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'beta-freeze-test-secret-over-32-chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
    AMAZON_TAG: 'fitcheck3d-live-21',
    CUELINKS_PID: '11223344',
    ADMITAD_CODE: 'adm_fc_live',
    MEESHO_CREATOR_ID: 'fc_creator_live',
    PARTNER_CONSOLE_KEY: 'beta-freeze-partner-key-24+',
    TRYON_PROVIDER: 'mock',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Beta Freeze version & endpoints check
    const root = await (await fetch(`${baseUrl}/`)).json();
    assert.ok(root.roadmapDay >= 25);
    const v1 = await (await fetch(`${baseUrl}/api/v1`)).json();
    assert.ok(Array.isArray(v1.endpoints.legal) && Array.isArray(v1.endpoints.partner));

    // 2. Legal compliance & network audit ready
    const legalHtml = await fetch(`${baseUrl}/legal/affiliate-disclosure`);
    assert.equal(legalHtml.status, 200);
    const audit = await (await fetch(`${baseUrl}/api/affiliate/networks`)).json();
    assert.equal(audit.allNetworksProductionReady, true);

    // 3. Register shopper, browse catalog, verify deep-link attribution
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Beta Tester',
        email: 'beta@example.com',
        password: 'BetaPassword123!',
      }),
    });
    assert.equal(reg.status, 201);
    const { token } = await reg.json();
    const authHdr = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const catalog = await (await fetch(`${baseUrl}/api/catalog?gender=female&limit=1`)).json();
    const item = catalog.items[0];
    const verifyRes = await fetch(`${baseUrl}/api/affiliate/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: item.productUrl }),
    });
    assert.equal(verifyRes.status, 200);
    const verifiedLink = await verifyRes.json();
    assert.equal(verifiedLink.verified, true);

    // 4. Run Try-On render + warm repeat hit
    const tryonMiss = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({
        gender: item.gender,
        bodyBand: 'balanced',
        slot: item.slot === 'dress' ? 'dress' : 'top',
        productUrl: item.productUrl,
      }),
    });
    assert.equal(tryonMiss.status, 202);
    const { pollUrl } = await tryonMiss.json();
    const jobDone = await pollUntilDone(baseUrl, pollUrl, { Authorization: `Bearer ${token}` });
    assert.equal(jobDone.status, 'completed');

    const tryonHit = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({
        gender: item.gender,
        bodyBand: 'balanced',
        slot: item.slot === 'dress' ? 'dress' : 'top',
        productUrl: item.productUrl,
      }),
    });
    assert.equal(tryonHit.status, 200);
    assert.equal(tryonHit.headers.get('x-cache'), 'HIT');

    // 5. Log outbound click & verify Partner Console captures both clicks and try-on funnel metrics
    const clickRes = await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: authHdr,
      body: JSON.stringify({
        title: item.title,
        platform: item.platform,
        priceInr: item.priceInr,
        commissionRate: item.commissionRate,
        recommendedSize: 'M',
        targetUrl: verifiedLink.affiliateUrl,
        itemRef: item.externalId,
      }),
    });
    assert.equal(clickRes.status, 201);

    const partnerOverview = await (
      await fetch(`${baseUrl}/api/partner/overview?days=30`, {
        headers: { 'X-Partner-Key': 'beta-freeze-partner-key-24+' },
      })
    ).json();
    assert.equal(partnerOverview.summary.totalClicks, 1);
    assert.equal(partnerOverview.networkReadiness.allNetworksProductionReady, true);
    assert.equal(partnerOverview.tryonSummary.totalJobs, 2);
    assert.equal(partnerOverview.tryonSummary.completedJobs, 2);
    assert.equal(partnerOverview.tryonSummary.cachedHits, 1);

    const partnerCsv = await fetch(`${baseUrl}/api/partner/clicks?format=csv`, {
      headers: { 'X-Partner-Key': 'beta-freeze-partner-key-24+' },
    });
    assert.equal(partnerCsv.status, 200);
    const csvText = await partnerCsv.text();
    assert.ok(csvText.includes(item.externalId));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
