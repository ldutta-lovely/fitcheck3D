import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { runLaunchVerification } from '../src/services/launchVerify.js';

test('Day 30 Launch Verification: Full v1.0 smoke suite confirms health, legal, affiliate attribution, clicks, try-on CDN, and partner metrics', async () => {
  const store = createMemoryStore();
  const partnerKey = 'day30-launch-partner-key-24+';
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    AMAZON_TAG: 'fc3d-launch-21',
    CUELINKS_PID: '556677',
    ADMITAD_CODE: 'adm_launch_1',
    MEESHO_CREATOR_ID: 'fc_creator_launch',
    PARTNER_CONSOLE_KEY: partnerKey,
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const report = await runLaunchVerification({
      baseUrl,
      partnerHeaders: { 'X-Partner-Key': partnerKey },
    });
    assert.equal(report.passed, true, `Failed launch checks: ${JSON.stringify(report.results)}`);
    assert.equal(report.totalChecks, 8);
    assert.equal(report.passedCount, 8);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
