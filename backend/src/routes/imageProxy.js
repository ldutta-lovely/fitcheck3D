import express from 'express';
import { ALLOWED_IMAGE_MIME_TYPES, validateAndReadRasterImage } from '../utils/imageValidator.js';
import { safeFetchWithRedirects } from '../utils/ssrfGuard.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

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

      const validated = await validateAndReadRasterImage(upstream, {
        maxBytes: MAX_IMAGE_BYTES,
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      });
      if (!validated.ok) {
        return res.status(validated.status).json({
          error: validated.error,
          code: validated.code,
        });
      }

      res.setHeader('Content-Type', validated.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      return res.status(200).send(validated.buffer);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
