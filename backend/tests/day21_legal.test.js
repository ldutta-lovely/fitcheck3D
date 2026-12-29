import assert from 'node:assert/strict';
import test from 'node:test';
import { renderLegalDocumentHtml } from '../data/legalDocuments.js';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';

test('Day 21: Legal & compliance endpoints serve Privacy Policy, Terms, and Affiliate Disclosure in JSON and sanitized HTML', async () => {
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Index lists all 3 required compliance docs
    const indexRes = await fetch(`${baseUrl}/api/legal`);
    assert.equal(indexRes.status, 200);
    const indexBody = await indexRes.json();
    assert.equal(indexBody.documents.length, 3);
    assert.match(indexBody.disclosureBanner, /commission/i);

    // 2. JSON responses for privacy, terms, and affiliate-disclosure
    for (const slug of ['privacy', 'terms', 'affiliate-disclosure']) {
      const res = await fetch(`${baseUrl}/api/legal/${slug}`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('cache-control'), /max-age=3600/);
      const body = await res.json();
      assert.equal(body.document.slug, slug);
      assert.ok(Array.isArray(body.document.sections) && body.document.sections.length >= 3);
    }

    // 3. Affiliate disclosure explicitly names covered Indian/global partner networks
    const discBody = await (await fetch(`${baseUrl}/api/legal/affiliate-disclosure`)).json();
    const networkPlatforms = discBody.document.networks.map((n) => n.platform);
    for (const p of ['amazon', 'myntra', 'ajio', 'flipkart', 'meesho']) {
      assert.ok(networkPlatforms.includes(p), `Expected network ${p} in affiliate disclosure`);
    }

    // 4. Crawler-friendly HTML routes (/legal/:slug and ?format=html) with strict CSP headers
    const htmlRes = await fetch(`${baseUrl}/legal/affiliate-disclosure`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type'), /text\/html/i);
    assert.match(htmlRes.headers.get('vary'), /Accept/i);
    assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');
    assert.match(htmlRes.headers.get('content-security-policy'), /default-src 'none'/);
    const html = await htmlRes.text();
    assert.ok(html.includes('FitCheck 3D'));
    assert.ok(html.includes('commission'));

    const viaAcceptJson = await fetch(`${baseUrl}/legal/privacy`, {
      headers: { Accept: 'application/json' },
    });
    assert.equal(viaAcceptJson.status, 200);
    assert.match(viaAcceptJson.headers.get('content-type'), /application\/json/i);

    const viaFormatParam = await fetch(`${baseUrl}/api/legal/privacy?format=html`);
    assert.equal(viaFormatParam.status, 200);
    assert.match(viaFormatParam.headers.get('content-type'), /text\/html/i);

    // Reject malformed LEGAL_CONTACT_EMAIL cleanly falling back to default
    const invalidEmailEnv = getEnv({ LEGAL_CONTACT_EMAIL: 'javascript:alert(1)' });
    assert.equal(invalidEmailEnv.legalContactEmail, 'compliance@fitcheck3d.app');

    // 5. Validation & 404 guards (no prototype pollution via __proto__/toString slugs)
    const protoRes = await fetch(`${baseUrl}/api/legal/toString`);
    assert.equal(protoRes.status, 404);

    const badFormat = await fetch(`${baseUrl}/api/legal/privacy?format=xml`);
    assert.equal(badFormat.status, 400);

    const dupFormat = await fetch(`${baseUrl}/api/legal/privacy?format=json&format=html`);
    assert.equal(dupFormat.status, 400);

    // 6. HTML renderer escapes injected markup cleanly
    const xssDocHtml = renderLegalDocumentHtml({
      slug: 'privacy',
      title: '<script>alert(1)</script>',
      version: '1.0',
      contactEmail: '"><img src=x onerror=alert(1)>',
      summary: 'Summary & notes',
      sections: [{ heading: '<b>H1</b>', body: '<svg onload=1>' }],
    });
    assert.equal(xssDocHtml.includes('<script>'), false);
    assert.equal(xssDocHtml.includes('<svg'), false);
    assert.ok(xssDocHtml.includes('&lt;script&gt;'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
