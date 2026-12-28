import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getEnv } from '../src/config/env.js';
import { createMemoryStore } from '../src/db/memoryStore.js';
import { isDisallowedIp, validateRemoteUrlWithDns } from '../src/utils/ssrfGuard.js';

test('SSRF guard blocks IPv4 private/metadata/CGNAT and IPv6/IPv4-mapped loopback ranges', async () => {
  for (const badIp of [
    '127.0.0.1',
    '10.0.0.5',
    '100.64.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.10',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
  ]) {
    assert.equal(isDisallowedIp(badIp), true, `Expected ${badIp} to be blocked`);
  }

  for (const goodIp of ['93.184.216.34', '104.18.2.20', '2606:4700:4700::1111']) {
    assert.equal(isDisallowedIp(goodIp), false, `Expected ${goodIp} to be allowed`);
  }

  const badPort = await validateRemoteUrlWithDns('https://cdn.example.com:6379/img.jpg', {
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
  });
  assert.equal(badPort.ok, false);
  assert.equal(badPort.reason, 'DISALLOWED_PORT');

  const dnsRebind = await validateRemoteUrlWithDns('https://rebind.example.com/img.jpg', {
    lookupFn: async () => [{ address: '10.0.0.8', family: 4 }],
  });
  assert.equal(dnsRebind.ok, false);
  assert.equal(dnsRebind.reason, 'SSRF_BLOCKED');
});

test('GET /api/image-proxy enforces SSRF checks, blocks SVG/oversized responses, and proxies safe images', async () => {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fetchImpl = async (url) => {
    const s = String(url);
    if (s.includes('redirect-ssrf')) {
      return {
        ok: false,
        status: 302,
        headers: new Map([['location', 'http://169.254.169.254/latest/meta-data/']]),
      };
    }
    if (s.includes('evil.svg')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/svg+xml']]),
        arrayBuffer: async () => Buffer.from('<svg onload=alert(1)/>'),
      };
    }
    if (s.includes('huge.jpg')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([
          ['content-type', 'image/jpeg'],
          ['content-length', String(8 * 1024 * 1024)],
        ]),
        arrayBuffer: async () => Buffer.alloc(16),
      };
    }
    if (s.includes('spoofed.png')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/png']]),
        arrayBuffer: async () => Buffer.from('<html><script>alert(1)</script></html>'),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => pngBytes,
    };
  };

  const lookupFn = async () => [{ address: '93.184.216.34', family: 4 }];
  const store = createMemoryStore();
  const env = getEnv({ NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const app = createApp({ store, env, fetchImpl, lookupFn, skipDnsCheck: false });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const svgRes = await fetch(`${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/evil.svg')}`);
    assert.equal(svgRes.status, 415);

    const hugeRes = await fetch(`${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/huge.jpg')}`);
    assert.equal(hugeRes.status, 413);

    const redirectSsrf = await fetch(
      `${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/redirect-ssrf')}`
    );
    assert.equal(redirectSsrf.status, 422);

    const spoofedRes = await fetch(`${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/spoofed.png')}`);
    assert.equal(spoofedRes.status, 415);

    const okRes = await fetch(`${baseUrl}/api/image-proxy?url=${encodeURIComponent('https://cdn.example.com/kurta.png')}`);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'image/png');
    assert.equal(okRes.headers.get('x-content-type-options'), 'nosniff');
    const bodyBuf = Buffer.from(await okRes.arrayBuffer());
    assert.deepEqual(bodyBuf, pngBytes);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
