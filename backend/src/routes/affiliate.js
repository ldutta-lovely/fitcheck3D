import express from 'express';
import { auditAffiliateNetworks, verifyAffiliateDeepLink } from '../services/affiliateNetworkAudit.js';
import { rewriteAffiliateUrl } from '../services/affiliateRewriter.js';
import { isPlainObject, VALID_PLATFORMS } from '../utils/validators.js';

function parseAffiliateBodyOptions(req, env) {
  if (!isPlainObject(req.body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  if (
    req.body.platform !== undefined &&
    req.body.platform !== null &&
    typeof req.body.platform !== 'string'
  ) {
    return { ok: false, error: 'platform must be a string' };
  }
  const platformOverride = req.body.platform ? req.body.platform.trim().toLowerCase() : undefined;
  if (platformOverride && !VALID_PLATFORMS.includes(platformOverride)) {
    return { ok: false, error: `platform must be one of: ${VALID_PLATFORMS.join(', ')}` };
  }
  if (req.body.preferAppDeepLink !== undefined && typeof req.body.preferAppDeepLink !== 'boolean') {
    return { ok: false, error: 'preferAppDeepLink must be a boolean' };
  }
  return {
    ok: true,
    platformOverride,
    preferAppDeepLink: req.body.preferAppDeepLink ?? true,
    opts: {
      platform: platformOverride,
      preferAppDeepLink: req.body.preferAppDeepLink ?? true,
      amazonTag: env.amazonTag,
      cuelinksPid: env.cuelinksPid,
      admitadCode: env.admitadCode,
      meeshoCreatorId: env.meeshoCreatorId,
      earnkaroId: env.earnkaroId,
    },
  };
}

export function createAffiliateRouter({ env }) {
  const router = express.Router();

  router.get('/networks', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(auditAffiliateNetworks(env));
  });

  router.post('/verify', (req, res) => {
    const parsed = parseAffiliateBodyOptions(req, env);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error, code: 'VALIDATION_ERROR' });
    }
    const verified = verifyAffiliateDeepLink({
      url: req.body.url,
      platform: parsed.platformOverride,
      preferAppDeepLink: parsed.preferAppDeepLink,
      env,
    });
    if (!verified.ok) {
      return res.status(400).json({
        error: verified.error || 'Invalid product URL',
        code: 'VALIDATION_ERROR',
      });
    }
    return res.status(200).json(verified);
  });

  router.post('/rewrite', (req, res) => {
    const parsed = parseAffiliateBodyOptions(req, env);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error, code: 'VALIDATION_ERROR' });
    }
    const opts = parsed.opts;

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
