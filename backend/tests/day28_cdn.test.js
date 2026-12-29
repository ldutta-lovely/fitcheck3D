import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { buildCdnAssetUrl } from '../src/utils/cdnHeaders.js';

test('Day 28 CDN & Asset Headers: immutable try-on assets, proxy CORP/ETag/304, and CDN base URL validation', async () => {
  assert.equal(
    buildCdnAssetUrl('/api/tryon/assets/a.png', 'https://cdn.fitcheck3d.example/'),
    'https://cdn.fitcheck3d.example/api/tryon/assets/a.png'
  );
  // Reject unsafe local/private or query-polluted CDN base URLs
  assert.equal(buildCdnAssetUrl('/api/tryon/assets/a.png', 'http://127.0.0.1:8080'), '/api/tryon/assets/a.png');
  assert.equal(buildCdnAssetUrl('/api/tryon/assets/a.png', 'https://cdn.example.com?v=1'), '/api/tryon/assets/a.png');

  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: new Map([['content-type', 'image/png']]),
    arrayBuffer: async () => pngBytes,
  });

  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', TRYON_PROVIDER: 'mock' });
  const app = createApp({ store, env, fetchImpl, skipDnsCheck: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Proxied image includes CDN Cache-Control, CORP, ETag, and honors If-None-Match -> 304
    const imgUrl = `${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/item.png')}`;
    const proxyRes = await fetch(imgUrl);
    assert.equal(proxyRes.status, 200);
    assert.equal(proxyRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.match(proxyRes.headers.get('cache-control'), /public, max-age=86400, stale-while-revalidate=604800/);
    const etag = proxyRes.headers.get('etag');
    assert.ok(etag);

    const notModified = await fetch(imgUrl, { headers: { 'If-None-Match': etag } });
    assert.equal(notModified.status, 304);

    // 2. Try-on asset serves immutable CDN headers + CORP: cross-origin + ETag/304
    const createRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: 'https://www.myntra.com/p/9901',
      }),
    });
    const { pollUrl } = await createRes.json();
    let job = null;
    for (let i = 0; i < 30; i++) {
      job = (await (await fetch(`${baseUrl}${pollUrl}`)).json()).job;
      if (job.status === 'completed' || job.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    assert.equal(job.status, 'completed');

    const assetRes = await fetch(`${baseUrl}${job.resultImageUrl}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.match(assetRes.headers.get('cache-control'), /immutable/);
    const assetEtag = assetRes.headers.get('etag');
    assert.ok(assetEtag);

    const asset304 = await fetch(`${baseUrl}${job.resultImageUrl}`, {
      headers: { 'If-None-Match': assetEtag },
    });
    assert.equal(asset304.status, 304);

    // 3. Catalog & size charts expose short CDN cache headers
    const catRes = await fetch(`${baseUrl}/api/catalog?limit=1`);
    assert.match(catRes.headers.get('cache-control'), /max-age=300/);
    const scRes = await fetch(`${baseUrl}/api/size-charts`);
    assert.match(scRes.headers.get('cache-control'), /max-age=3600/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
