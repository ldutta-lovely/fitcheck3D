import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { auditAffiliateNetworks } from '../src/services/affiliateNetworkAudit.js';

test('Day 22: Affiliate network audit detects placeholder vs active publisher IDs without leaking raw IDs', async () => {
  const store = createMemoryStore();
  const placeholderEnv = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const placeholderApp = createApp({ store, env: placeholderEnv });
  const server1 = placeholderApp.listen(0);
  await new Promise((resolve) => server1.once('listening', resolve));
  const base1 = `http://127.0.0.1:${server1.address().port}`;

  try {
    const res = await fetch(`${base1}/api/affiliate/networks`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.totalNetworks, 4);
    assert.equal(body.allNetworksProductionReady, false);
    assert.equal(body.placeholderCount, 4);
    assert.equal(body.activeCount, 0);
    assert.equal(body.complianceChecklist.affiliateDisclosurePath, '/legal/affiliate-disclosure');
    // Raw default PID 'FITCHECK_PID' must be masked, never returned plaintext
    assert.equal(JSON.stringify(body).includes('FITCHECK_PID'), false);
  } finally {
    await new Promise((resolve) => server1.close(resolve));
  }

  // With production custom IDs across all 4 networks
  const activeEnv = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AMAZON_TAG: 'fitchecklive-21',
    CUELINKS_PID: '998877',
    ADMITAD_CODE: 'adm_live_9876',
    MEESHO_CREATOR_ID: 'creator_meesho_01',
    EARNKARO_ID: 'ek_live_42',
  });
  const activeApp = createApp({ store, env: activeEnv });
  const server2 = activeApp.listen(0);
  await new Promise((resolve) => server2.once('listening', resolve));
  const base2 = `http://127.0.0.1:${server2.address().port}`;

  try {
    const res = await fetch(`${base2}/api/affiliate/networks`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.allNetworksProductionReady, true);
    assert.equal(body.activeCount, 4);
    assert.equal(body.placeholderCount, 0);
    assert.ok(body.networks.every((n) => n.status === 'ready' && n.attributionVerified));
    // Secrets remain masked in GET response
    const serialized = JSON.stringify(body);
    assert.equal(serialized.includes('adm_live_9876'), false);
    assert.equal(serialized.includes('ek_live_42'), false);

    // POST /api/affiliate/verify validates retailer URLs safely and confirms attribution
    const verifyRes = await fetch(`${base2}/api/affiliate/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://www.flipkart.com/mens-shirt/p/itm123',
        preferAppDeepLink: true,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.platform, 'flipkart');
    assert.equal(verifyBody.verified, true);
    assert.ok(verifyBody.affiliateUrl.includes('ad.admitad.com/g/adm_live_9876/'));

    // Reject non-standard ports, private SSRF hosts, and non-boolean preferAppDeepLink
    const badPort = await fetch(`${base2}/api/affiliate/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.amazon.in:6379/dp/B09EXAMPLE' }),
    });
    assert.equal(badPort.status, 400);

    const badBool = await fetch(`${base2}/api/affiliate/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.amazon.in/dp/B09EXAMPLE', preferAppDeepLink: 'false' }),
    });
    assert.equal(badBool.status, 400);

    // EarnKaro ID alone satisfies Meesho/EarnKaro readiness even if MEESHO_CREATOR_ID stays default
    const earnkaroOnlyAudit = auditAffiliateNetworks(
      getEnv({
        AMAZON_TAG: 'fc-21',
        CUELINKS_PID: '991122',
        ADMITAD_CODE: 'adm_1122',
        EARNKARO_ID: 'ek_live_99',
      })
    );
    assert.equal(earnkaroOnlyAudit.allNetworksProductionReady, true);
  } finally {
    await new Promise((resolve) => server2.close(resolve));
  }
});
