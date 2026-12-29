import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { maskPublisherId } from '../src/services/affiliateNetworkAudit.js';
import { hashPassword, signToken } from '../src/utils/security.js';

test('Day 25 Bugfixes: EarnKaro fallback attribution, short-ID masking, strict /rewrite validation, and Bearer spacing', async () => {
  assert.equal(maskPublisherId('ab12c'), '*****');
  assert.equal(maskPublisherId('123456'), '******');
  assert.equal(maskPublisherId('1234567'), '12***67');

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AMAZON_TAG: 'fc-live-21',
    CUELINKS_PID: '991122',
    ADMITAD_CODE: 'adm_live_01',
    EARNKARO_ID: 'ek_live_99',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. EarnKaro ID activates meesho attribution in rewrite, verify, catalog, and networks audit
    const nets = await (await fetch(`${baseUrl}/api/affiliate/networks`)).json();
    assert.equal(nets.allNetworksProductionReady, true);
    const meeshoNet = nets.networks.find((n) => n.id === 'meesho');
    assert.equal(meeshoNet.attributionVerified, true);

    const rewritten = await (
      await fetch(`${baseUrl}/api/affiliate/rewrite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://www.meesho.com/cotton-kurti/p/demo01' }),
      })
    ).json();
    assert.equal(rewritten.ok, true);
    assert.ok(rewritten.affiliateUrl.includes('creator=ek_live_99'));

    const verified = await (
      await fetch(`${baseUrl}/api/affiliate/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://www.meesho.com/cotton-kurti/p/demo01' }),
      })
    ).json();
    assert.equal(verified.verified, true);
    assert.ok(verified.affiliateUrl.includes('creator=ek_live_99'));

    const meeshoCatalog = await (await fetch(`${baseUrl}/api/catalog?platform=meesho&limit=1`)).json();
    assert.ok(meeshoCatalog.items[0].affiliateUrl.includes('creator=ek_live_99'));

    // 2. Strict /rewrite validation (rejects non-standard port, non-boolean preferAppDeepLink, non-string platform)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/affiliate/rewrite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: 'https://www.myntra.com:6379/p/1' }),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/affiliate/rewrite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: 'https://www.myntra.com/p/1', preferAppDeepLink: 'false' }),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/affiliate/rewrite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: 'https://www.myntra.com/p/1', platform: 123 }),
        })
      ).status,
      400
    );

    // 3. Multi-space RFC 6750 Bearer Authorization header works cleanly
    const reg = await (
      await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Multi Space', email: 'multispace@example.com', password: 'Password123!' }),
      })
    ).json();
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer   ${reg.token}` },
    });
    assert.equal(meRes.status, 200);

    // 4. Saved look garment snapshot sanitizes unsafe color strings
    const lookRes = await fetch(`${baseUrl}/api/looks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: JSON.stringify({
        name: 'Color Safety Look',
        swatch: '#1a1917',
        gender: 'female',
        heightCm: 164,
        weightKg: 58,
        shape: 'balanced',
        skinToneId: 'wheatish',
        fitPref: 'regular',
        activeOutfitMode: 'separates',
        topItem: {
          title: 'Safe Kurta',
          platform: 'myntra',
          slot: 'top',
          color: '<script>alert(1)</script>',
          price: 999,
          url: 'https://www.myntra.com/p/1',
        },
      }),
    });
    assert.equal(lookRes.status, 201);
    const lookBody = await lookRes.json();
    assert.equal(lookBody.look.topItem.color, '#4b6e8c');

    // 5. Public /api/stats recentClicks never leaks ipHash, userAgent, or userId, while CSV returns X-Total-Count
    await fetch(`${baseUrl}/api/clicks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
        'User-Agent': 'SecretAgentBrowser/1.0',
      },
      body: JSON.stringify({
        title: 'Click Telemetry Item',
        platform: 'myntra',
        priceInr: 1200,
        targetUrl: 'https://www.myntra.com/p/22',
      }),
    });
    const stats = await (await fetch(`${baseUrl}/api/stats?days=30&limit=5`)).json();
    assert.equal(stats.recentClicks.length, 1);
    assert.equal('ipHash' in stats.recentClicks[0], false);
    assert.equal('userAgent' in stats.recentClicks[0], false);
    assert.equal('userId' in stats.recentClicks[0], false);

    const partnerUser = await store.createUser({
      email: 'partner-d25bug@example.com',
      name: 'Partner Op',
      passwordHash: await hashPassword('PartnerPass123!'),
      role: 'partner',
    });
    const pToken = signToken(
      { sub: partnerUser.id, email: partnerUser.email, role: 'partner' },
      env.authSecret,
      3600
    );
    const csvRes = await fetch(`${baseUrl}/api/partner/clicks?format=csv`, {
      headers: { Authorization: `Bearer ${pToken}` },
    });
    assert.equal(csvRes.status, 200);
    assert.equal(csvRes.headers.get('x-total-count'), '1');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Day 25 Bugfixes: MemoryStore bounds affiliate clicks array cleanly at 5000', async () => {
  const store = createMemoryStore();
  for (let i = 0; i < 5005; i++) {
    await store.recordClick({
      title: `Click ${i}`,
      platform: 'myntra',
      priceInr: 500,
      commissionRate: 8,
      estCommissionInr: 40,
      targetUrl: `https://www.myntra.com/p/${i}`,
      subId: `fc_${i}`,
    });
  }
  const paged = await store.listPartnerClicks({ days: 30, limit: 10, offset: 0 });
  assert.equal(paged.total, 5000);
});
