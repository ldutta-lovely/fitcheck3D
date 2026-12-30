import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Day 31 (v1.1): AI Color Combination Advisor returns scored skin-tone & occasion harmonies plus catalog pairings', async () => {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const palettesRes = await fetch(`${baseUrl}/api/advisor/palettes`);
    assert.equal(palettesRes.status, 200);
    assert.match(palettesRes.headers.get('cache-control'), /max-age=3600/);
    const palettesBody = await palettesRes.json();
    assert.ok(palettesBody.skinTones.includes('wheatish'));
    assert.ok(palettesBody.palette.length >= 10);

    // 1. Terracotta kurta top for wheatish skin & festive occasion recommends high-contrast pairings + bottom catalog items
    const advRes = await fetch(`${baseUrl}/api/advisor/colors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseColor: '#8f3d2e',
        skinToneId: 'wheatish',
        gender: 'female',
        slot: 'top',
        occasion: 'festive',
        limit: 4,
      }),
    });
    assert.equal(advRes.status, 200);
    const adv = await advRes.json();
    assert.equal(adv.recommendations.length, 4);
    assert.ok(adv.recommendations[0].score >= adv.recommendations[3].score);
    assert.ok(adv.recommendations.every((r) => r.targetSlot === 'bottom' && r.contrastRatio > 1));
    assert.ok(Array.isArray(adv.matchingCatalogItems) && adv.matchingCatalogItems.length > 0);
    assert.ok(adv.matchingCatalogItems.every((i) => i.slot === 'bottom' && i.affiliateUrl.includes('http')));

    // 2. Named alias ("black") + short hex ("#000") work cleanly
    const shortHexRes = await fetch(`${baseUrl}/api/advisor/colors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseColor: '#000',
        gender: 'male',
        slot: 'bottom',
        occasion: 'office',
        includeCatalog: false,
      }),
    });
    assert.equal(shortHexRes.status, 200);
    const shortBody = await shortHexRes.json();
    assert.equal(shortBody.input.baseColor, '#000000');
    assert.equal(shortBody.matchingCatalogItems.length, 0);

    const aliasRes = await fetch(`${baseUrl}/api/advisor/colors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseColor: 'white',
        skinToneId: 'dusky',
        gender: 'female',
        slot: 'top',
        occasion: 'festive',
      }),
    });
    assert.equal(aliasRes.status, 200);
    const aliasBody = await aliasRes.json();
    assert.equal(aliasBody.input.baseColor, '#f4f1ea');
    assert.ok(aliasBody.matchingCatalogItems.every((i) => typeof i.matchScore === 'number' && i.matchedColorName));

    // 3. Rejects invalid colors, empty/non-string skinToneId, boolean limit, male dress slot, and non-boolean includeCatalog
    for (const badBody of [
      { baseColor: 'javascript:alert(1)' },
      { baseColor: '#1e3a5f', skinToneId: 'alien' },
      { baseColor: '#1e3a5f', skinToneId: '' },
      { baseColor: '#1e3a5f', skinToneId: 123 },
      { baseColor: '#1e3a5f', limit: true },
      { baseColor: '#1e3a5f', gender: 'male', slot: 'dress' },
      { baseColor: '#1e3a5f', includeCatalog: 'false' },
      { baseColor: '#1e3a5f', occasion: ['casual'] },
      { baseColor: '#1e3a5f', occasion: 'invalid' },
    ]) {
      const errRes = await fetch(`${baseUrl}/api/advisor/colors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(badBody),
      });
      assert.equal(errRes.status, 400);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
