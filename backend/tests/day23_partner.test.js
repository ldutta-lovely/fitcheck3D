import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { hashPassword, signToken } from '../src/utils/security.js';

test('Day 23: Partner Console enforces authorization and serves click projections & sanitized CSV exports', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    AUTH_SECRET: 'test-partner-secret-long-enough-1234',
    PARTNER_CONSOLE_KEY: 'partner-ops-secret-9988',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Seed regular user and partner user
    const regUser = await (
      await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Regular Shopper',
          email: 'shopper-d23@example.com',
          password: 'Password123!',
          role: 'admin', // self-register must still create 'user'
        }),
      })
    ).json();

    const partnerUser = await store.createUser({
      email: 'partner@fitcheck3d.app',
      name: 'FitCheck Partner',
      passwordHash: await hashPassword('PartnerPass123!'),
      role: 'partner',
    });
    const partnerToken = signToken(
      { sub: partnerUser.id, email: partnerUser.email, role: partnerUser.role },
      env.authSecret,
      3600
    );

    // Record real outbound clicks (including one formula-injection attempt in title)
    for (const clickPayload of [
      {
        title: '=HYPERLINK("https://evil.test","Free")',
        platform: 'myntra',
        priceInr: 1000,
        commissionRate: 10,
        recommendedSize: 'M',
        targetUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
        itemRef: 'w-kurta-1',
      },
      {
        title: 'Levi 511 Jeans',
        platform: 'amazon',
        priceInr: 2000,
        commissionRate: 5,
        recommendedSize: '32',
        targetUrl: 'https://www.amazon.in/dp/B09EXAMPLE',
        itemRef: 'm-jeans-1',
      },
    ]) {
      const clickRes = await fetch(`${baseUrl}/api/clicks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clickPayload),
      });
      assert.equal(clickRes.status, 201);
    }

    // 1. Authorization enforcement: unauth -> 401, regular user -> 403, wrong API key -> 401
    assert.equal((await fetch(`${baseUrl}/api/partner/overview`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/partner/overview`, {
          headers: { Authorization: `Bearer ${regUser.token}` },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/partner/overview`, {
          headers: { 'X-Partner-Key': 'wrong-key' },
        })
      ).status,
      401
    );

    // 2. Partner JWT receives full overview with custom CVR/approval projections & scenarios
    const ovRes = await fetch(
      `${baseUrl}/api/partner/overview?days=30&conversionRate=5&approvalRate=80`,
      { headers: { Authorization: `Bearer ${partnerToken}` } }
    );
    assert.equal(ovRes.status, 200);
    assert.equal(ovRes.headers.get('cache-control'), 'no-store');
    const ov = await ovRes.json();
    assert.equal(ov.summary.totalClicks, 2);
    assert.equal(ov.summary.totalGrossInr, 3000);
    assert.equal(ov.summary.estTotalCommissionInr, 200); // 100 + 100
    // 5% of 200 = 10 gross comm; 80% approval = 8 net payout
    assert.equal(ov.projections.conversionRatePct, 5);
    assert.equal(ov.projections.approvalRatePct, 80);
    assert.equal(ov.projections.projectedNetPayoutInr, 8);
    assert.equal(ov.projections.scenarios.length, 3);
    assert.equal(ov.byPlatform.length, 2);
    assert.equal(ov.dailySeries.length, 1);
    assert.equal(ov.topItems.length, 2);
    assert.ok(ov.byRecommendedSize.some((s) => s.recommendedSize === 'M'));
    assert.ok(ov.networkReadiness);

    // 3. Operator X-Partner-Key accesses paginated clicks JSON & formula-safe CSV export
    const csvRes = await fetch(`${baseUrl}/api/partner/clicks?format=csv&limit=10&offset=0`, {
      headers: { 'X-Partner-Key': 'partner-ops-secret-9988' },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /text\/csv/i);
    assert.equal(csvRes.headers.get('x-content-type-options'), 'nosniff');
    const csvBody = await csvRes.text();
    assert.ok(csvBody.includes(`"'=HYPERLINK`), 'CSV formula trigger must be prefixed cleanly');

    // JSON pagination & platform filter via partner console
    const pagedRes = await fetch(`${baseUrl}/api/partner/clicks?platform=myntra&limit=1&offset=0`, {
      headers: { 'X-Partner-Key': 'partner-ops-secret-9988' },
    });
    assert.equal(pagedRes.status, 200);
    const paged = await pagedRes.json();
    assert.equal(paged.total, 1);
    assert.equal(paged.clicks.length, 1);
    assert.equal(paged.clicks[0].platform, 'myntra');
    assert.equal('ipHash' in paged.clicks[0], false);

    // Validation bounds on query parameters
    const badCvr = await fetch(`${baseUrl}/api/partner/overview?conversionRate=0.05`, {
      headers: { 'X-Partner-Key': 'partner-ops-secret-9988' },
    });
    assert.equal(badCvr.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
