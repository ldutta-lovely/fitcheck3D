import crypto from 'node:crypto';
import express from 'express';
import { hashIp } from '../utils/security.js';
import { readQueryParam, VALID_PLATFORMS, validateClickInput } from '../utils/validators.js';

export function createClicksRouter({ store, optionalAuth }) {
  const router = express.Router();

  router.post('/clicks', optionalAuth, async (req, res, next) => {
    try {
      const parsed = validateClickInput(req.body);
      if (!parsed.ok) {
        return res.status(400).json({
          error: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: parsed.errors,
        });
      }

      const subId = `fc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const referrer =
        parsed.data.referrer ||
        (typeof req.headers.referer === 'string' ? req.headers.referer.slice(0, 512) : null);
      const userAgent =
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent'].slice(0, 256)
          : null;

      const click = await store.recordClick({
        ...parsed.data,
        userId: req.user?.id ?? null,
        subId,
        referrer,
        userAgent,
        ipHash: hashIp(req.ip),
      });

      return res.status(201).json({ click });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/stats', async (req, res, next) => {
    try {
      const daysP = readQueryParam(req.query.days, 'days');
      const limitP = readQueryParam(req.query.limit, 'limit');
      const platP = readQueryParam(req.query.platform, 'platform');
      for (const p of [daysP, limitP, platP]) {
        if (!p.ok) return res.status(400).json({ error: p.error, code: 'VALIDATION_ERROR' });
      }
      const daysRaw = daysP.value !== null ? Number(daysP.value) : 30;
      const limitRaw = limitP.value !== null ? Number(limitP.value) : 20;
      const platform = platP.value ? platP.value.toLowerCase() : null;

      if (!Number.isInteger(daysRaw) || daysRaw < 1 || daysRaw > 365) {
        return res.status(400).json({
          error: 'days query parameter must be an integer between 1 and 365',
          code: 'VALIDATION_ERROR',
        });
      }
      if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 100) {
        return res.status(400).json({
          error: 'limit query parameter must be an integer between 1 and 100',
          code: 'VALIDATION_ERROR',
        });
      }
      if (platform && !VALID_PLATFORMS.includes(platform)) {
        return res.status(400).json({
          error: `platform must be one of: ${VALID_PLATFORMS.join(', ')}`,
          code: 'VALIDATION_ERROR',
        });
      }

      const stats = await store.getClickStats({
        days: daysRaw,
        limit: limitRaw,
        platform,
      });

      return res.status(200).json(stats);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
