import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

function close(server) {
  return new Promise((ready, reject) => server.close(error => error ? reject(error) : ready()));
}

export async function startBackendPreview({ fetchImpl, backendEnv = {} }) {
  assert(process.env.FITCHECK_BACKEND_DIR, 'Set FITCHECK_BACKEND_DIR to the backend directory on back-end.');
  const fromBackend = path => import(pathToFileURL(resolve(process.env.FITCHECK_BACKEND_DIR, path)).href);
  const [{ createApp }, { getEnv }, { createMemoryStore }] = await Promise.all([
    fromBackend('src/app.js'), fromBackend('src/config/env.js'), fromBackend('src/db/memoryStore.js'),
  ]);
  const env = getEnv({ ...backendEnv, NODE_ENV: 'test', STORAGE_MODE: 'memory' });
  const backend = createApp({ env, store: createMemoryStore(), fetchImpl }).listen(0, '127.0.0.1');
  await once(backend, 'listening');
  const api = `http://127.0.0.1:${backend.address().port}`;
  process.env.FITCHECK_CATALOG_PROXY_TARGET = api;

  try {
    const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
    return {
      api,
      origin: server.resolvedUrls.local[0],
      close: () => Promise.all([close(server.httpServer), close(backend)]),
    };
  } catch (error) {
    await close(backend);
    throw error;
  }
}

export const rasterFixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

export function productMetadata({ title, brand, price, image }) {
  return new Response([
    `<meta property="og:title" content="${title}">`,
    `<meta property="product:brand" content="${brand}">`,
    `<meta property="product:price:amount" content="${price}">`,
    '<meta property="product:price:currency" content="INR">',
    `<meta property="og:image" content="${image}">`,
  ].join(''), { headers: { 'Content-Type': 'text/html' } });
}
