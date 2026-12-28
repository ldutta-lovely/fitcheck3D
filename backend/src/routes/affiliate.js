import express from 'express';
import { rewriteAffiliateUrl } from '../services/affiliateRewriter.js';
import { isPlainObject, VALID_PLATFORMS } from '../utils/validators.js';

export function createAffiliateRouter({ env }) {
  const router = express.Router();

  router.post('/rewrite', (req, res) => {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        error: 'Request body must be a JSON object',
        code: 'VALIDATION_ERROR',
      });
    }

    const platformOverride = req.body.platform ? String(req.body.platform).toLowerCase() : undefined;
    if (platformOverride && !VALID_PLATFORMS.includes(platformOverride)) {
      return res.status(400).json({
        error: `platform must be one of: ${VALID_PLATFORMS.join(', ')}`,
        code: 'VALIDATION_ERROR',
      });
    }

    const opts = {
      platform: platformOverride,
      preferAppDeepLink: req.body.preferAppDeepLink !== false,
      amazonTag: env.amazonTag,
      cuelinksPid: env.cuelinksPid,
      admitadCode: env.admitadCode,
      meeshoCreatorId: env.meeshoCreatorId,
    };

    if (Array.isArray(req.body.urls)) {
      if (req.body.urls.length === 0 || req.body.urls.length > 50) {
        return res.status(400).json({
          error: 'urls array must contain between 1 and 50 URLs',
          code: 'VALIDATION_ERROR',
        });
      }
      const results = req.body.urls.map((raw) => ({
        originalUrl: raw,
        ...rewriteAffiliateUrl(raw, opts),
      }));
      return res.status(200).json({ results });
    }

    const result = rewriteAffiliateUrl(req.body.url, opts);
    if (!result.ok) {
      return res.status(400).json({
        error: 'Invalid product URL',
        code: 'VALIDATION_ERROR',
        details: [result.error],
      });
    }

    return res.status(200).json({
      originalUrl: req.body.url,
      ...result,
    });
  });

  return router;
}
