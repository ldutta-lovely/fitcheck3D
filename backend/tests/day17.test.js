import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Migration 003 defines tryon_jobs, tryon_result_cache, and tryon_daily_usage', async () => {
  const sql = await fs.readFile(path.resolve(__dirname, '../migrations/003_tryon_jobs_and_cache.sql'), 'utf8');
  for (const tbl of ['tryon_jobs', 'tryon_result_cache', 'tryon_daily_usage']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`, 'i'));
  }
});

test('POST /api/tryon queues async job, GET /api/tryon/:id polls completion, and asset endpoint serves output safely', async () => {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory', TRYON_PROVIDER: 'mock' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        style: 'kurta',
        title: 'Anouk Block-Print Kurta',
        color: '#8f3d2e',
        productUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
      }),
    });
    assert.equal(createRes.status, 202);
    const created = await createRes.json();
    assert.equal(created.job.status, 'queued');
    assert.ok(created.pollUrl.startsWith('/api/tryon/'));

    // Poll until completed
    let job = null;
    for (let i = 0; i < 20; i++) {
      const pollRes = await fetch(`${baseUrl}${created.pollUrl}`);
      assert.equal(pollRes.status, 200);
      const pollBody = await pollRes.json();
      job = pollBody.job;
      if (job.status === 'completed' || job.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.equal(job.status, 'completed');
    assert.ok(job.resultImageUrl.startsWith('/api/tryon/assets/'));

    const assetRes = await fetch(`${baseUrl}${job.resultImageUrl}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');
    const svg = await assetRes.text();
    assert.ok(svg.includes('<svg'));

    const travRes = await fetch(`${baseUrl}/api/tryon/assets/..%2Fpackage.json`);
    assert.equal(travRes.status, 400);

    const badJobId = await fetch(`${baseUrl}/api/tryon/not-a-uuid`);
    assert.equal(badJobId.status, 400);

    // Day 17 hardening: reject non-standard ports in productUrl and garmentImageUrl
    const badProdPort = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        productUrl: 'https://www.myntra.com:6379/kurtas/anouk/1234/buy',
      }),
    });
    assert.equal(badProdPort.status, 422);

    const badImgPort = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        productUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
        garmentImageUrl: 'https://cdn.example.com:6379/kurta.jpg',
      }),
    });
    assert.equal(badImgPort.status, 422);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('POST /api/tryon validates remote VTON image MIME/signature/size and blocks spoofed payloads', async () => {
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  let mode = 'spoofed';

  const fetchImpl = async (url) => {
    const s = String(url);
    if (s === 'https://api.fashn.ai/v1/run') {
      const remoteUrl =
        mode === 'spoofed'
          ? 'https://cdn.example.com/spoofed.png'
          : mode === 'oversized'
          ? 'https://cdn.example.com/huge.jpg'
          : 'https://cdn.example.com/valid-tryon.jpg';
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: `fashn-${mode}`, output: remoteUrl }),
      };
    }
    if (s.includes('spoofed.png')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/png']]),
        arrayBuffer: async () => Buffer.from('<html>not a png</html>'),
      };
    }
    if (s.includes('huge.jpg')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([
          ['content-type', 'image/jpeg'],
          ['content-length', String(9 * 1024 * 1024)],
        ]),
        arrayBuffer: async () => Buffer.alloc(16),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/jpeg']]),
      arrayBuffer: async () => jpegBytes,
    };
  };

  const store = createMemoryStore();
  const env = getEnv({
    NODE_ENV: 'test',
    STORAGE_MODE: 'memory',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'test-fashn-key',
    TRYON_DAILY_ANON_QUOTA: '5',
  });
  const app = createApp({ store, env, fetchImpl, skipDnsCheck: true });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function submitAndPoll(idx) {
    const createRes = await fetch(`${baseUrl}/api/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gender: 'female',
        bodyBand: 'balanced',
        slot: 'top',
        productUrl: `https://www.myntra.com/kurtas/anouk/${9000 + idx}/buy`,
      }),
    });
    assert.equal(createRes.status, 202);
    const { pollUrl } = await createRes.json();
    for (let i = 0; i < 30; i++) {
      const r = await fetch(`${baseUrl}${pollUrl}`);
      const b = await r.json();
      if (b.job.status === 'completed' || b.job.status === 'failed') return b.job;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error('Job polling timed out');
  }

  try {
    mode = 'spoofed';
    const spoofedJob = await submitAndPoll(1);
    assert.equal(spoofedJob.status, 'failed');
    assert.match(spoofedJob.errorMessage, /signature|MIME/i);
    assert.equal(spoofedJob.resultImageUrl, null);

    mode = 'oversized';
    const bigJob = await submitAndPoll(2);
    assert.equal(bigJob.status, 'failed');
    assert.match(bigJob.errorMessage, /8 MB|size/i);

    mode = 'valid';
    const okJob = await submitAndPoll(3);
    assert.equal(okJob.status, 'completed');
    assert.ok(okJob.resultImageUrl.endsWith('.jpg'));
    const assetRes = await fetch(`${baseUrl}${okJob.resultImageUrl}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('content-type'), 'image/jpeg');
    assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
