import assert from 'node:assert/strict';
import test from 'node:test';
import { BODY_BANDS, getBodyReference, listBodyReferences } from '../data/bodyReferences.js';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Body reference catalog exposes all 8 studio silhouettes and rejects unsafe referenceBaseUrl', () => {
  const all = listBodyReferences();
  assert.equal(all.length, 8);
  for (const gender of ['female', 'male']) {
    for (const band of BODY_BANDS) {
      const ref = all.find((r) => r.gender === gender && r.bodyBand === band);
      assert.ok(ref, `Missing reference ${gender}-${band}`);
      assert.equal(ref.previewUrl, `/api/tryon/references/${gender}/${band}/preview`);
      assert.equal(ref.modelImageUrl, ref.previewUrl);
      assert.equal(ref.cdnUrl, null);
    }
  }

  const withCdn = getBodyReference({
    gender: 'female',
    bodyBand: 'curvy',
    referenceBaseUrl: 'https://cdn.fitcheck3d.example/studio/',
  });
  assert.equal(withCdn.cdnUrl, 'https://cdn.fitcheck3d.example/studio/female-curvy.png');
  assert.equal(withCdn.modelImageUrl, withCdn.cdnUrl);

  const withUnsafeBase = getBodyReference({
    gender: 'male',
    bodyBand: 'balanced',
    referenceBaseUrl: 'http://127.0.0.1:8080/internal',
  });
  assert.equal(withUnsafeBase.cdnUrl, null);
  assert.equal(withUnsafeBase.modelImageUrl, '/api/tryon/references/male/balanced/preview');
});

test('GET /api/tryon/references and preview endpoints serve studio silhouettes and bind modelImageUrl into jobs', async () => {
  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'mock',
    TRYON_REFERENCE_BASE_URL: 'https://cdn.fitcheck3d.example/refs',
  });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const allRes = await fetch(`${baseUrl}/api/tryon/references`);
    assert.equal(allRes.status, 200);
    const allBody = await allRes.json();
    assert.equal(allBody.count, 8);
    assert.equal(allBody.references.length, 8);

    const femaleRes = await fetch(`${baseUrl}/api/tryon/references?gender=female`);
    assert.equal(femaleRes.status, 200);
    const femaleBody = await femaleRes.json();
    assert.equal(femaleBody.count, 4);
    assert.ok(femaleBody.references.every((r) => r.gender === 'female'));

    const singleRes = await fetch(`${baseUrl}/api/tryon/references?gender=male&bodyBand=plus`);
    assert.equal(singleRes.status, 200);
    const singleBody = await singleRes.json();
    assert.equal(singleBody.count, 1);
    assert.equal(singleBody.references[0].modelImageUrl, 'https://cdn.fitcheck3d.example/refs/male-plus.png');

    const badFilter = await fetch(`${baseUrl}/api/tryon/references?gender=unknown`);
    assert.equal(badFilter.status, 400);

    const dupFilter = await fetch(`${baseUrl}/api/tryon/references?gender=female&gender=male`);
    assert.equal(dupFilter.status, 400);

    const previewRes = await fetch(`${baseUrl}/api/tryon/references/female/curvy/preview`);
    assert.equal(previewRes.status, 200);
    assert.match(previewRes.headers.get('content-type'), /image\/svg\+xml/i);
    assert.equal(previewRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(previewRes.headers.get('content-security-policy'), "default-src 'none'");
    assert.equal(previewRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    const svg = await previewRes.text();
    assert.ok(svg.includes('FEMALE / CURVY'));

    const missingPreview = await fetch(`${baseUrl}/api/tryon/references/female/giant/preview`);
    assert.equal(missingPreview.status, 404);

    // Invalid bodyBand on POST /api/tryon should return 422 instead of silently falling back
    const invalidBandCreate = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'giant',
        productUrl: 'https://www.myntra.com/tops/mango/1122/buy',
      }),
    });
    assert.equal(invalidBandCreate.status, 422);

    // Verify BMI 19.2 aligns with slender bmiRange [17.5..19.9]
    const slenderCreate = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'male',
        bmi: 19.2,
        slot: 'top',
        productUrl: 'https://www.myntra.com/shirts/roadster/8844/buy',
      }),
    });
    assert.equal(slenderCreate.status, 202);
    const slenderBody = await slenderCreate.json();
    assert.equal(slenderBody.job.bodyBand, 'slender');
    assert.equal(slenderBody.job.modelImageUrl, 'https://cdn.fitcheck3d.example/refs/male-slender.png');

    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${baseUrl}${slenderBody.pollUrl}`);
      const b = await r.json();
      if (b.job.status === 'completed' || b.job.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    // Ensure POST /api/tryon uses the resolved studio reference modelImageUrl
    const createRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bmi: 27.5,
        slot: 'top',
        productUrl: 'https://www.myntra.com/tops/mango/1122/buy',
      }),
    });
    assert.equal(createRes.status, 202);
    const created = await createRes.json();
    assert.equal(created.job.bodyBand, 'curvy');
    assert.equal(created.job.modelImageUrl, 'https://cdn.fitcheck3d.example/refs/female-curvy.png');

    // Wait for background job completion cleanly before closing server
    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${baseUrl}${created.pollUrl}`);
      const b = await r.json();
      if (b.job.status === 'completed' || b.job.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
