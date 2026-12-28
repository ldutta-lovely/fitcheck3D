import express from 'express';
import { safeFetchWithRedirects } from '../utils/ssrfGuard.js';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function matchesImageSignature(buf, mime) {
  if (!buf || buf.length < 4) return false;
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (mime === 'image/webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mime === 'image/avif') {
    return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

async function readBoundedBuffer(response, maxBytes) {
  const clHeader = response.headers?.get?.('content-length');
  if (clHeader && Number(clHeader) > maxBytes) {
    return { tooLarge: true };
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) return { tooLarge: true };
    return { tooLarge: false, buffer: Buffer.from(ab) };
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { tooLarge: true };
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return { tooLarge: false, buffer: Buffer.concat(chunks) };
}

/**
 * Day 14: Safe thumbnail image proxy with SSRF + MIME + size enforcement.
 */
export function createImageProxyRouter({ fetchImpl, lookupFn, skipDnsCheck = false } = {}) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const rawUrl = req.query.url;
      if (!rawUrl || typeof rawUrl !== 'string') {
        return res.status(400).json({
          error: 'url query parameter is required',
          code: 'BAD_REQUEST',
        });
      }

      const fetchResult = await safeFetchWithRedirects(rawUrl, {
        fetchImpl,
        lookupFn,
        skipDnsCheck,
        timeoutMs: 5000,
        maxRedirects: 3,
        headers: {
          'User-Agent': 'FitCheck3DImageProxy/1.0',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5',
        },
      });

      if (!fetchResult.ok) {
        const isValidation = ['INVALID_URL', 'SSRF_BLOCKED', 'DISALLOWED_PORT', 'INVALID_REDIRECT'].includes(
          fetchResult.reason
        );
        const status =
          fetchResult.reason === 'UPSTREAM_TIMEOUT'
            ? 504
            : isValidation
            ? 422
            : 502;
        return res.status(status).json({
          error: fetchResult.error || 'Image URL could not be fetched safely',
          code: isValidation ? 'VALIDATION_ERROR' : fetchResult.reason,
        });
      }

      const upstream = fetchResult.response;
      if (!upstream.ok) {
        return res.status(502).json({
          error: `Upstream image server returned HTTP ${upstream.status}`,
          code: 'RETAILER_UNAVAILABLE',
        });
      }

      const rawCt = (upstream.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME_TYPES.has(rawCt)) {
        return res.status(415).json({
          error: 'Unsupported image content type (SVG and non-image payloads are blocked)',
          code: 'UNSUPPORTED_MEDIA_TYPE',
        });
      }

      const readRes = await readBoundedBuffer(upstream, MAX_IMAGE_BYTES);
      if (readRes.tooLarge) {
        return res.status(413).json({
          error: 'Image exceeds maximum allowed 5 MB size',
          code: 'PAYLOAD_TOO_LARGE',
        });
      }
      if (!matchesImageSignature(readRes.buffer, rawCt)) {
        return res.status(415).json({
          error: 'Image binary content does not match declared MIME type',
          code: 'UNSUPPORTED_MEDIA_TYPE',
        });
      }

      res.setHeader('Content-Type', rawCt === 'image/jpg' ? 'image/jpeg' : rawCt);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      return res.status(200).send(readRes.buffer);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
