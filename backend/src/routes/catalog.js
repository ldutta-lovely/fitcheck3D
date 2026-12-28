import express from 'express';
import { rewriteAffiliateUrl } from '../services/affiliateRewriter.js';
import { matchBrandSize } from '../services/sizeEngine.js';
import {
  VALID_FIT_PREFS,
  VALID_GENDERS,
  VALID_PLATFORMS,
  validateCustomMeasurements,
} from '../utils/validators.js';

const VALID_SLOTS = ['top', 'bottom', 'dress'];
const VALID_SORTS = ['relevance', 'price_asc', 'price_desc', 'rating'];

function enrichCatalogItem(item, aff, chartRows, sizeMatch = null) {
  const discountPct =
    item.mrpInr && item.mrpInr > item.priceInr
      ? Math.round(((item.mrpInr - item.priceInr) / item.mrpInr) * 100)
      : 0;
  const estCommissionInr = Math.round(((item.priceInr * (item.commissionRate || 0)) / 100) * 100) / 100;

  return {
    ...item,
    discountPct,
    estCommissionInr,
    affiliateUrl: aff.ok ? aff.affiliateUrl : item.productUrl,
    affiliateMethod: aff.ok ? aff.method : null,
    ...(chartRows ? { sizeChart: chartRows } : {}),
    ...(sizeMatch ? { sizeMatch } : {}),
  };
}

export function createCatalogRouter({ store, env }) {
  const router = express.Router();

  function affiliateOpts() {
    return {
      amazonTag: env.amazonTag,
      cuelinksPid: env.cuelinksPid,
      admitadCode: env.admitadCode,
      meeshoCreatorId: env.meeshoCreatorId,
    };
  }

  async function loadChartLookup(gender) {
    const allCharts = await store.listBrandSizeCharts({ gender: gender || null });
    const map = new Map();
    for (const row of allCharts) {
      const key = `${row.brand.toLowerCase()}|${row.gender}|${row.slot}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    return map;
  }

  function resolveChartRows(chartMap, brandName, gender, slot) {
    const bKey = (brandName || 'Standard').toLowerCase();
    return (
      chartMap.get(`${bKey}|${gender}|${slot}`) ||
      chartMap.get(`standard|${gender}|${slot}`) ||
      []
    );
  }

  router.get('/', async (req, res, next) => {
    try {
      const gender = req.query.gender ? String(req.query.gender).toLowerCase() : null;
      const platform = req.query.platform ? String(req.query.platform).toLowerCase() : null;
      const slot = req.query.slot ? String(req.query.slot).toLowerCase() : null;
      const style = req.query.style ? String(req.query.style).trim().toLowerCase() : null;
      const brand = req.query.brand ? String(req.query.brand).trim() : null;
      const q = req.query.q ? String(req.query.q).trim().slice(0, 100) : null;
      const sort = req.query.sort ? String(req.query.sort).toLowerCase() : 'relevance';

      const page = req.query.page !== undefined ? Number(req.query.page) : 1;
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : 24;
      const minPrice = req.query.minPrice !== undefined ? Number(req.query.minPrice) : null;
      const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : null;

      if (gender && !VALID_GENDERS.includes(gender)) {
        return res.status(400).json({ error: 'gender must be female or male', code: 'VALIDATION_ERROR' });
      }
      if (platform && !VALID_PLATFORMS.includes(platform)) {
        return res.status(400).json({ error: `platform must be one of: ${VALID_PLATFORMS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }
      if (slot && !VALID_SLOTS.includes(slot)) {
        return res.status(400).json({ error: `slot must be one of: ${VALID_SLOTS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }
      if (!VALID_SORTS.includes(sort)) {
        return res.status(400).json({ error: `sort must be one of: ${VALID_SORTS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }
      if (!Number.isInteger(page) || page < 1) {
        return res.status(400).json({ error: 'page must be a positive integer', code: 'VALIDATION_ERROR' });
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        return res.status(400).json({ error: 'limit must be an integer between 1 and 100', code: 'VALIDATION_ERROR' });
      }
      if (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) {
        return res.status(400).json({ error: 'minPrice must be a non-negative number', code: 'VALIDATION_ERROR' });
      }
      if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
        return res.status(400).json({ error: 'maxPrice must be a non-negative number', code: 'VALIDATION_ERROR' });
      }
      if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
        return res.status(400).json({ error: 'minPrice cannot exceed maxPrice', code: 'VALIDATION_ERROR' });
      }

      const measCheck = validateCustomMeasurements({
        chest: req.query.chestCm,
        waist: req.query.waistCm,
        hip: req.query.hipCm,
      });
      if (!measCheck.ok) {
        return res.status(400).json({ error: measCheck.error, code: 'VALIDATION_ERROR' });
      }

      const fitPref = req.query.fitPref ? String(req.query.fitPref).toLowerCase() : 'regular';
      if (!VALID_FIT_PREFS.includes(fitPref)) {
        return res.status(400).json({ error: `fitPref must be one of: ${VALID_FIT_PREFS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }

      const includeSizeCharts = String(req.query.includeSizeCharts || 'false').toLowerCase() === 'true';
      const meas = measCheck.value;

      const result = await store.listCatalogItems({
        gender,
        platform,
        slot,
        style,
        brand,
        q,
        minPrice,
        maxPrice,
        sort,
        page,
        limit,
      });

      const chartMap = await loadChartLookup(gender);
      const affOpts = affiliateOpts();

      const items = result.items.map((item) => {
        const aff = rewriteAffiliateUrl(item.productUrl, { ...affOpts, platform: item.platform });
        const chartRows = resolveChartRows(chartMap, item.sizeChartBrand || item.brand, item.gender, item.slot);
        const sizeMatch = meas
          ? matchBrandSize({
              rows: chartRows,
              chestCm: meas.chest ?? null,
              waistCm: meas.waist ?? null,
              hipCm: meas.hip ?? null,
              slot: item.slot,
              fitPref,
              style: item.style,
            })
          : null;

        return enrichCatalogItem(item, aff, includeSizeCharts ? chartRows : null, sizeMatch);
      });

      return res.status(200).json({
        items,
        pagination: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const idParam = String(req.params.id || '').trim();
      if (!idParam || idParam.length > 120) {
        return res.status(400).json({ error: 'Invalid catalog item ID', code: 'INVALID_ID' });
      }
      const item = await store.findCatalogItem(idParam);
      if (!item) {
        return res.status(404).json({ error: 'Catalog item not found', code: 'NOT_FOUND' });
      }
      const chartMap = await loadChartLookup(item.gender);
      const sizeChart = resolveChartRows(chartMap, item.sizeChartBrand || item.brand, item.gender, item.slot);
      const aff = rewriteAffiliateUrl(item.productUrl, { ...affiliateOpts(), platform: item.platform });

      return res.status(200).json({
        item: enrichCatalogItem(item, aff, sizeChart, null),
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
