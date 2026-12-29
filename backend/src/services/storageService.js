import fs from 'node:fs/promises';
import path from 'node:path';

const SAFE_KEY_RE = /^[a-zA-Z0-9_-]{4,80}\.(png|jpg|jpeg|webp|avif|svg)$/;
const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};

export function isValidStorageKey(key) {
  return typeof key === 'string' && SAFE_KEY_RE.test(key);
}

/**
 * Object storage abstraction for generated try-on outputs (`memory` or `disk`).
 */
export function createTryonStorage({ mode = 'disk', baseDir = './storage/tryon' } = {}) {
  const memoryObjects = new Map();
  const resolvedDir = path.resolve(baseDir);

  return {
    mode,

    async putObject({ key, buffer, mimeType }) {
      if (!isValidStorageKey(key)) {
        throw new Error('Invalid storage key');
      }
      const ext = key.split('.').pop().toLowerCase();
      const resolvedMime = mimeType || MIME_BY_EXT[ext] || 'application/octet-stream';

      if (mode === 'memory') {
        memoryObjects.set(key, { buffer: Buffer.from(buffer), mimeType: resolvedMime });
        if (memoryObjects.size > 500) {
          const oldest = memoryObjects.keys().next().value;
          memoryObjects.delete(oldest);
        }
      } else {
        await fs.mkdir(resolvedDir, { recursive: true });
        await fs.writeFile(path.join(resolvedDir, key), buffer);
      }

      return {
        key,
        mimeType: resolvedMime,
        publicPath: `/api/tryon/assets/${key}`,
      };
    },

    async getObject(key) {
      if (!isValidStorageKey(key)) {
        return { ok: false, reason: 'INVALID_KEY' };
      }

      const ext = key.split('.').pop().toLowerCase();
      const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';

      if (mode === 'memory') {
        const hit = memoryObjects.get(key);
        if (!hit) return { ok: false, reason: 'NOT_FOUND' };
        return { ok: true, buffer: hit.buffer, mimeType: hit.mimeType };
      }

      const targetPath = path.join(resolvedDir, key);
      if (!targetPath.startsWith(resolvedDir + path.sep)) {
        return { ok: false, reason: 'INVALID_KEY' };
      }
      try {
        const buffer = await fs.readFile(targetPath);
        return { ok: true, buffer, mimeType };
      } catch {
        return { ok: false, reason: 'NOT_FOUND' };
      }
    },
  };
}
