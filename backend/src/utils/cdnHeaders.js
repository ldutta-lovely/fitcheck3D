import crypto from 'node:crypto';
import { validateStandardHttpUrl } from './validators.js';

/**
 * Sends a security-hardened binary/SVG asset response with CDN Cache-Control, CORP, and ETag/304 support.
 */
export function sendCachedAsset(
  req,
  res,
  {
    payload,
    contentType,
    maxAgeSeconds = 86400,
    staleWhileRevalidateSeconds = 604800,
    immutable = false,
  }
) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  const hash = crypto.createHash('sha256').update(buf).digest('base64url').slice(0, 24);
  const etag = `"${hash}"`;

  const directives = [
    'public',
    `max-age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    `stale-while-revalidate=${Math.max(0, Math.floor(staleWhileRevalidateSeconds))}`,
  ];
  if (immutable) directives.push('immutable');

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', directives.join(', '));
  res.setHeader('ETag', etag);

  const ifNoneMatch = String(req.headers?.['if-none-match'] || '').trim();
  if (ifNoneMatch) {
    const tags = ifNoneMatch.split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (tags.includes('*') || tags.includes(etag)) {
      return res.status(304).end();
    }
  }

  res.setHeader('Content-Length', String(buf.length));
  return res.status(200).send(buf);
}

/**
 * Builds an optional CDN asset base prefix safely, falling back to relative origin paths if invalid/unset.
 */
export function buildCdnAssetUrl(relativePath, cdnAssetBaseUrl = '') {
  const pathStr = String(relativePath || '').startsWith('/') ? String(relativePath) : `/${relativePath || ''}`;
  if (!cdnAssetBaseUrl || typeof cdnAssetBaseUrl !== 'string') return pathStr;
  const trimmed = cdnAssetBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return pathStr;
  const check = validateStandardHttpUrl(trimmed);
  if (!check.ok) return pathStr;
  const parsed = new URL(check.url);
  if (parsed.search || parsed.hash) return pathStr;
  return `${trimmed}${pathStr}`;
}
