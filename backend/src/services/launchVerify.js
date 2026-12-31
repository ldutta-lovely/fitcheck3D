import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.js';
import { getEnv } from '../config/env.js';
import { createMemoryStore } from '../db/memoryStore.js';

/**
 * Verifies core live v1.0 launch endpoints, affiliate tag attribution, and try-on/asset delivery.
 */
export async function runLaunchVerification({
  baseUrl,
  fetchImpl = globalThis.fetch,
  partnerHeaders = {},
} = {}) {
  const results = [];
  const record = (name, ok, detail = null) => {
    results.push({ name, ok, detail });
    return ok;
  };

  const rootRes = await fetchImpl(`${baseUrl}/`);
  const rootJson = rootRes.ok ? await rootRes.json() : null;
  record(
    'service_root',
    rootRes.status === 200 && Number(rootJson?.roadmapDay) >= 30,
    `status=${rootRes.status}`
  );

  const readyRes = await fetchImpl(`${baseUrl}/api/health/ready`);
  record('readiness_probe', readyRes.status === 200, `status=${readyRes.status}`);

  const v1Res = await fetchImpl(`${baseUrl}/api/v1`);
  const v1Json = v1Res.ok ? await v1Res.json() : null;
  record(
    'api_v1_index',
    v1Res.status === 200 && ['v1-launch-ready', 'v1.1-ready'].includes(v1Json?.status)
  );

  const legalRes = await fetchImpl(`${baseUrl}/legal/affiliate-disclosure`);
  record(
    'affiliate_disclosure_html',
    legalRes.status === 200 && (legalRes.headers.get('content-type') || '').includes('text/html')
  );

  // Confirm affiliate tag attribution on live deep-link verifications across key Indian retailers
  const testUrls = [
    { platform: 'amazon', url: 'https://www.amazon.in/dp/B09EXAMPLE' },
    { platform: 'myntra', url: 'https://www.myntra.com/kurtas/anouk/1234/buy' },
    { platform: 'flipkart', url: 'https://www.flipkart.com/shirt/p/itm123' },
    { platform: 'meesho', url: 'https://www.meesho.com/cotton-kurti/p/demo1' },
  ];
  let allLinksOk = true;
  for (const sample of testUrls) {
    const vRes = await fetchImpl(`${baseUrl}/api/affiliate/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: sample.url }),
    });
    const vBody = vRes.ok ? await vRes.json() : null;
    const ok = vRes.status === 200 && vBody?.verified === true && vBody?.platform === sample.platform;
    if (!ok) allLinksOk = false;
  }
  record('affiliate_tag_attribution', allLinksOk);

  // Log real test click
  const clickRes = await fetchImpl(`${baseUrl}/api/clicks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Launch Verification Cotton Kurta',
      platform: 'myntra',
      priceInr: 999,
      recommendedSize: 'M',
      targetUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
      itemRef: 'launch-verify-1',
    }),
  });
  const clickBody = clickRes.ok ? await clickRes.json() : null;
  record('click_tracking', clickRes.status === 201 && Boolean(clickBody?.click?.subId));

  // Verify Try-On + immutable asset delivery + CORP header
  const tryRes = await fetchImpl(`${baseUrl}/api/tryon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gender: 'female',
      bodyBand: 'balanced',
      slot: 'top',
      productUrl: 'https://www.myntra.com/kurtas/anouk/1234/buy',
    }),
  });
  let tryOk = false;
  if (tryRes.status === 202 || tryRes.status === 200) {
    const created = await tryRes.json();
    let finalJob = created.job;
    for (let i = 0; i < 30 && finalJob?.status !== 'completed' && finalJob?.status !== 'failed'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      const p = await fetchImpl(`${baseUrl}${created.pollUrl}`);
      if (p.ok) finalJob = (await p.json()).job;
    }
    if (finalJob?.status === 'completed' && finalJob.storageKey) {
      const originAssetPath = `/api/tryon/assets/${finalJob.storageKey}`;
      const aRes = await fetchImpl(`${baseUrl}${originAssetPath}`);
      const etag = aRes.headers.get('etag');
      const notMod = etag ? await fetchImpl(`${baseUrl}${originAssetPath}`, { headers: { 'If-None-Match': etag } }) : null;
      tryOk =
        Boolean(finalJob.resultImageUrl) &&
        aRes.status === 200 &&
        aRes.headers.get('cross-origin-resource-policy') === 'cross-origin' &&
        (aRes.headers.get('cache-control') || '').includes('immutable') &&
        notMod?.status === 304;
    }
  }
  record('tryon_and_cdn_assets', tryOk);

  if (partnerHeaders && (partnerHeaders['X-Partner-Key'] || partnerHeaders.Authorization)) {
    const [ovRes, metricsRes] = await Promise.all([
      fetchImpl(`${baseUrl}/api/partner/overview`, { headers: partnerHeaders }),
      fetchImpl(`${baseUrl}/api/partner/metrics`, { headers: partnerHeaders }),
    ]);
    record('partner_console_and_metrics', ovRes.status === 200 && metricsRes.status === 200);
  }

  return {
    passed: results.every((r) => r.ok),
    totalChecks: results.length,
    passedCount: results.filter((r) => r.ok).length,
    results,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const selfTest = process.argv.includes('--self-test') || !process.env.BASE_URL;
  if (!selfTest) {
    const report = await runLaunchVerification({
      baseUrl: process.env.BASE_URL.replace(/\/+$/, ''),
      partnerHeaders: process.env.PARTNER_CONSOLE_KEY
        ? { 'X-Partner-Key': process.env.PARTNER_CONSOLE_KEY }
        : {},
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exit(1);
  } else {
    const key = 'launch-verify-partner-key-24+';
    const env = getEnv({
      NODE_ENV: 'test',
      STORAGE_MODE: 'memory',
      TRYON_PROVIDER: 'mock',
      PARTNER_CONSOLE_KEY: key,
    });
    const app = createApp({ store: createMemoryStore(), env });
    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const report = await runLaunchVerification({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        partnerHeaders: { 'X-Partner-Key': key },
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exit(1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}
