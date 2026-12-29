import express from 'express';
import { matchBrandSize } from '../services/sizeEngine.js';
import {
  isPlainObject,
  readQueryParam,
  VALID_FIT_PREFS,
  VALID_GENDERS,
  validateCustomMeasurements,
} from '../utils/validators.js';

const VALID_SLOTS = ['top', 'bottom', 'dress'];

export function createSizeChartsRouter({ store }) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const brandP = readQueryParam(req.query.brand, 'brand');
      const genderP = readQueryParam(req.query.gender, 'gender');
      const slotP = readQueryParam(req.query.slot, 'slot');
      for (const p of [brandP, genderP, slotP]) {
        if (!p.ok) return res.status(400).json({ error: p.error, code: 'VALIDATION_ERROR' });
      }
      const brand = brandP.value;
      const gender = genderP.value ? genderP.value.toLowerCase() : null;
      const slot = slotP.value ? slotP.value.toLowerCase() : null;

      if (gender && !VALID_GENDERS.includes(gender)) {
        return res.status(400).json({ error: 'gender must be female or male', code: 'VALIDATION_ERROR' });
      }
      if (slot && !VALID_SLOTS.includes(slot)) {
        return res.status(400).json({ error: 'slot must be top, bottom, or dress', code: 'VALIDATION_ERROR' });
      }

      const rows = await store.listBrandSizeCharts({ brand, gender, slot });
      const brands = Array.from(new Set(rows.map((r) => r.brand)));
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      return res.status(200).json({ brands, count: rows.length, rows });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/match', async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Request body must be a JSON object', code: 'VALIDATION_ERROR' });
      }
      const brand = typeof req.body.brand === 'string' && req.body.brand.trim() ? req.body.brand.trim() : 'Standard';
      const gender = req.body.gender;
      const slot = req.body.slot || 'top';
      const fitPref = req.body.fitPref || 'regular';
      const style = typeof req.body.style === 'string' ? req.body.style : 'tshirt';

      if (!VALID_GENDERS.includes(gender)) {
        return res.status(400).json({ error: 'gender must be female or male', code: 'VALIDATION_ERROR' });
      }
      if (!VALID_SLOTS.includes(slot)) {
        return res.status(400).json({ error: 'slot must be top, bottom, or dress', code: 'VALIDATION_ERROR' });
      }
      if (!VALID_FIT_PREFS.includes(fitPref)) {
        return res.status(400).json({ error: `fitPref must be one of: ${VALID_FIT_PREFS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }

      const measCheck = validateCustomMeasurements({
        chest: req.body.chestCm,
        waist: req.body.waistCm,
        hip: req.body.hipCm,
      });
      if (!measCheck.ok) {
        return res.status(400).json({ error: measCheck.error, code: 'VALIDATION_ERROR' });
      }
      if (!measCheck.value) {
        return res.status(400).json({
          error: 'At least one measurement (chestCm, waistCm, or hipCm) is required',
          code: 'VALIDATION_ERROR',
        });
      }
      const { chest: chestCm = null, waist: waistCm = null, hip: hipCm = null } = measCheck.value;

      let rows = await store.listBrandSizeCharts({ brand, gender, slot });
      let usedFallback = false;
      if (rows.length === 0) {
        rows = await store.listBrandSizeCharts({ brand: 'Standard', gender, slot });
        usedFallback = true;
      }

      if (rows.length === 0) {
        return res.status(404).json({ error: 'No size chart available for this gender/slot', code: 'NOT_FOUND' });
      }

      const match = matchBrandSize({ rows, chestCm, waistCm, hipCm, slot, fitPref, style });
      return res.status(200).json({
        requestedBrand: brand,
        usedFallback,
        match,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
