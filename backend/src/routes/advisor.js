import express from 'express';
import {
  recommendColorCombinations,
  VALID_OCCASIONS,
  VALID_SKIN_TONES,
  WARDROBE_PALETTE,
} from '../services/colorAdvisor.js';
import { rewriteAffiliateUrl } from '../services/affiliateRewriter.js';
import { isPlainObject, VALID_GENDERS } from '../utils/validators.js';

const VALID_SLOTS = ['top', 'bottom', 'dress'];

/**
 * Day 31 (v1.1): AI Color Combination & Outfit Harmony Advisor Router.
 */
export function createAdvisorRouter({ store, env } = {}) {
  const router = express.Router();

  router.get('/palettes', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      skinTones: VALID_SKIN_TONES,
      occasions: VALID_OCCASIONS,
      palette: WARDROBE_PALETTE,
    });
  });

  router.post('/colors', async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({
          error: 'Request body must be a JSON object',
          code: 'VALIDATION_ERROR',
        });
      }

      const gender = req.body.gender ?? 'female';
      if (!VALID_GENDERS.includes(gender)) {
        return res.status(400).json({ error: 'gender must be female or male', code: 'VALIDATION_ERROR' });
      }

      const slot = req.body.slot ?? 'top';
      if (!VALID_SLOTS.includes(slot)) {
        return res.status(400).json({ error: 'slot must be top, bottom, or dress', code: 'VALIDATION_ERROR' });
      }
      if (gender === 'male' && slot === 'dress') {
        return res.status(400).json({ error: 'dress slot is only supported for female outfits', code: 'VALIDATION_ERROR' });
      }

      if (req.body.occasion !== undefined && typeof req.body.occasion !== 'string') {
        return res.status(400).json({
          error: `occasion must be one of: ${VALID_OCCASIONS.join(', ')}`,
          code: 'VALIDATION_ERROR',
        });
      }
      const occasion = req.body.occasion !== undefined
        ? req.body.occasion.trim().toLowerCase()
        : 'casual';
      if (!VALID_OCCASIONS.includes(occasion)) {
        return res.status(400).json({
          error: `occasion must be one of: ${VALID_OCCASIONS.join(', ')}`,
          code: 'VALIDATION_ERROR',
        });
      }

      if (req.body.skinToneId !== undefined && typeof req.body.skinToneId !== 'string') {
        return res.status(400).json({
          error: `skinToneId must be one of: ${VALID_SKIN_TONES.join(', ')}`,
          code: 'VALIDATION_ERROR',
        });
      }

      const includeCatalog = req.body.includeCatalog ?? true;
      if (typeof includeCatalog !== 'boolean') {
        return res.status(400).json({
          error: 'includeCatalog must be a boolean',
          code: 'VALIDATION_ERROR',
        });
      }

      const hasValidLimitType =
        req.body.limit === undefined ||
        typeof req.body.limit === 'number' ||
        (typeof req.body.limit === 'string' && req.body.limit.trim() !== '');
      const limit = req.body.limit !== undefined ? Number(req.body.limit) : 4;
      if (!hasValidLimitType || !Number.isInteger(limit) || limit < 1 || limit > 8) {
        return res.status(400).json({
          error: 'limit must be an integer between 1 and 8',
          code: 'VALIDATION_ERROR',
        });
      }

      const advice = recommendColorCombinations({
        baseColor: req.body.baseColor,
        skinToneId: req.body.skinToneId === undefined ? 'wheatish' : req.body.skinToneId,
        gender,
        slot,
        occasion,
        limit,
      });
      if (!advice.ok) {
        return res.status(400).json({
          error: advice.error,
          code: 'VALIDATION_ERROR',
        });
      }

      let matchingCatalogItems = [];
      if (includeCatalog && store?.listCatalogItems) {
        const pairSlot = slot === 'top' ? 'bottom' : 'top';
        const catRes = await store.listCatalogItems({
          gender,
          slot: pairSlot,
          limit: 60,
          page: 1,
        });
        const recByCatalogColor = new Map();
        for (const rec of advice.recommendations) {
          const key = rec.catalogColor.toLowerCase();
          if (!recByCatalogColor.has(key)) {
            recByCatalogColor.set(key, rec);
          }
        }
        const matched = catRes.items
          .filter((item) => recByCatalogColor.has(String(item.color || '').toLowerCase()))
          .sort((a, b) => {
            const scoreA = recByCatalogColor.get(String(a.color || '').toLowerCase())?.score || 0;
            const scoreB = recByCatalogColor.get(String(b.color || '').toLowerCase())?.score || 0;
            return scoreB - scoreA;
          })
          .slice(0, 6);

        matchingCatalogItems = matched.map((item) => {
          const matchedRec = recByCatalogColor.get(String(item.color || '').toLowerCase());
          const aff = rewriteAffiliateUrl(item.productUrl, {
            platform: item.platform,
            amazonTag: env?.amazonTag,
            cuelinksPid: env?.cuelinksPid,
            admitadCode: env?.admitadCode,
            meeshoCreatorId: env?.meeshoCreatorId,
            earnkaroId: env?.earnkaroId,
          });
          return {
            id: item.id,
            externalId: item.externalId,
            title: item.title,
            brand: item.brand,
            platform: item.platform,
            slot: item.slot,
            color: item.color,
            matchedColorName: matchedRec?.name || null,
            matchScore: matchedRec?.score || null,
            priceInr: item.priceInr,
            affiliateUrl: aff.ok ? aff.affiliateUrl : item.productUrl,
          };
        });
      }

      return res.status(200).json({
        ...advice,
        matchingCatalogItems,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
