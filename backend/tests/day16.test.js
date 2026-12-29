import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { createTryonProvider, getTryonProviderStatus } from '../src/services/tryonProvider.js';

test('Try-On provider status reports readiness and enforces per-request cost caps without leaking keys', async () => {
  const unconfigured = getTryonProviderStatus(
    getEnv({ TRYON_PROVIDER: 'fashn', TRYON_API_KEY: '' }).tryon
  );
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.ready, false);

  const emptyCost = getTryonProviderStatus(
    getEnv({ TRYON_PROVIDER: 'fashn', TRYON_API_KEY: 'abc', TRYON_COST_PER_RUN_INR: '' }).tryon
  );
  assert.equal(emptyCost.estimatedCostInr, 6);

  const overCapCfg = getEnv({
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'secret-live-key',
    TRYON_COST_PER_RUN_INR: '25',
    TRYON_MAX_COST_INR: '15',
  }).tryon;
  const overCap = getTryonProviderStatus(overCapCfg);
  assert.equal(overCap.withinCap, false);
  assert.equal(overCap.ready, false);

  const provider = createTryonProvider({ tryonConfig: overCapCfg });
  const rejected = await provider.submitJob({
    gender: 'female',
    bodyBand: 'balanced',
    slot: 'top',
    modelImageUrl: 'https://example.com/m.png',
    garmentImageUrl: 'https://example.com/g.png',
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'COST_CAP_EXCEEDED');

  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', TRYON_PROVIDER: 'fashn', TRYON_API_KEY: 'secret-key-xyz' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/tryon/providers`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'fashn');
    assert.equal(body.ready, true);
    assert.equal(JSON.stringify(body).includes('secret-key-xyz'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
