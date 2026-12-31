import express from 'express';
import { rewriteAffiliateUrl } from '../services/affiliateRewriter.js';
import {
  convertFromInr,
  CURRENCY_META,
  formatCurrency,
  normalizeCurrencyCode,
  parseCurrencyRatesConfig,
  SUPPORTED_CURRENCIES,
} from '../services/currencyService.js';
import { matchBrandSize } from '../services/sizeEngine.js';
import {
  readQueryParam,
  VALID_FIT_PREFS,
  VALID_GENDERS,
  VALID_PLATFORMS,
  validateCustomMeasurements,
} from '../utils/validators.js';

const VALID_SLOTS = ['top', 'bottom', 'dress'];
const VALID_SORTS = ['relevance', 'price_asc', 'price_desc', 'rating'];

function enrichCatalogItem(item, aff, chartRows, sizeMatch = null, fxOptions = null) {
  const discountPct =
    item.mrpInr && item.mrpInr > item.priceInr
      ? Math.round(((item.mrpInr - item.priceInr) / item.mrpInr) * 100)
      : 0;
  const estCommissionInr = Math.round(((item.priceInr * (item.commissionRate || 0)) / 100) * 100) / 100;

  let fxFields = {};
  if (fxOptions?.currency) {
    const { currency, rates } = fxOptions;
    const displayPrice = convertFromInr(item.priceInr, currency, rates);
    const displayMrp = item.mrpInr !== null ? convertFromInr(item.mrpInr, currency, rates) : null;
    fxFields = {
      displayCurrency: currency,
      displayPrice,
      displayMrp,
      formattedDisplayPrice: formatCurrency(displayPrice, currency),
      exchangeRate: currency === 'INR' ? 1 : Number(rates[currency] ?? CURRENCY_META[currency].defaultRatePerInr),
    };
  }

  return {
    ...item,
    discountPct,
    estCommissionInr,
    ...fxFields,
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
      earnkaroId: env.earnkaroId,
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

  const activeRates = env?.currencyRates || parseCurrencyRatesConfig();

  function resolveCurrencyOption(rawQueryValue) {
    const parsed = readQueryParam(rawQueryValue, 'currency');
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (parsed.value === null) return { ok: true, fxOptions: null };
    const normalized = normalizeCurrencyCode(parsed.value);
    if (!normalized) {
      return {
        ok: false,
        error: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
      };
    }
    return {
      ok: true,
      fxOptions: {
        currency: normalized,
        rates: activeRates,
      },
    };
  }

  router.get('/', async (req, res, next) => {
    try {
      const qFields = ['gender', 'platform', 'slot', 'style', 'brand', 'q', 'sort', 'page', 'limit', 'minPrice', 'maxPrice', 'fitPref', 'includeSizeCharts', 'chestCm', 'waistCm', 'hipCm'];
      const qp = {};
      for (const name of qFields) {
        const parsedParam = readQueryParam(req.query[name], name);
        if (!parsedParam.ok) {
          return res.status(400).json({ error: parsedParam.error, code: 'VALIDATION_ERROR' });
        }
        qp[name] = parsedParam.value;
      }

      const gender = qp.gender ? qp.gender.toLowerCase() : null;
      const platform = qp.platform ? qp.platform.toLowerCase() : null;
      const slot = qp.slot ? qp.slot.toLowerCase() : null;
      const style = qp.style ? qp.style.toLowerCase() : null;
      const brand = qp.brand;
      const q = qp.q ? qp.q.slice(0, 100) : null;
      const sort = qp.sort ? qp.sort.toLowerCase() : 'relevance';

      const page = qp.page !== null ? Number(qp.page) : 1;
      const limit = qp.limit !== null ? Number(qp.limit) : 24;
      const minPrice = qp.minPrice !== null ? Number(qp.minPrice) : null;
      const maxPrice = qp.maxPrice !== null ? Number(qp.maxPrice) : null;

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
        chest: qp.chestCm,
        waist: qp.waistCm,
        hip: qp.hipCm,
      });
      if (!measCheck.ok) {
        return res.status(400).json({ error: measCheck.error, code: 'VALIDATION_ERROR' });
      }

      const fitPref = qp.fitPref ? qp.fitPref.toLowerCase() : 'regular';
      if (!VALID_FIT_PREFS.includes(fitPref)) {
        return res.status(400).json({ error: `fitPref must be one of: ${VALID_FIT_PREFS.join(', ')}`, code: 'VALIDATION_ERROR' });
      }

      const fxCheck = resolveCurrencyOption(req.query.currency);
      if (!fxCheck.ok) {
        return res.status(400).json({ error: fxCheck.error, code: 'VALIDATION_ERROR' });
      }

      const includeSizeCharts = String(qp.includeSizeCharts || 'false').toLowerCase() === 'true';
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

        return enrichCatalogItem(item, aff, includeSizeCharts ? chartRows : null, sizeMatch, fxCheck.fxOptions);
      });

      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
      return res.status(200).json({
        ...(fxCheck.fxOptions ? { currency: fxCheck.fxOptions.currency } : {}),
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
      const fxCheck = resolveCurrencyOption(req.query.currency);
      if (!fxCheck.ok) {
        return res.status(400).json({ error: fxCheck.error, code: 'VALIDATION_ERROR' });
      }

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

      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
      return res.status(200).json({
        item: enrichCatalogItem(item, aff, sizeChart, null, fxCheck.fxOptions),
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
