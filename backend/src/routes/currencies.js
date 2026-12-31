import express from 'express';
import {
  convertCurrencyAmount,
  getCurrencyCatalog,
  SUPPORTED_CURRENCIES,
} from '../services/currencyService.js';
import { readQueryParam } from '../utils/validators.js';

/**
 * Day 33 (v1.1): Multi-Currency FX & Locale Pricing Router.
 */
export function createCurrenciesRouter({ env } = {}) {
  const router = express.Router();

  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      baseCurrency: 'INR',
      supportedCurrencies: SUPPORTED_CURRENCIES,
      currencies: getCurrencyCatalog(env?.currencyRates),
    });
  });

  router.get('/convert', (req, res) => {
    const qAmount = readQueryParam(req.query.amount, 'amount');
    const qFrom = readQueryParam(req.query.from, 'from');
    const qTo = readQueryParam(req.query.to, 'to');
    for (const qCheck of [qAmount, qFrom, qTo]) {
      if (!qCheck.ok) {
        return res.status(400).json({ error: qCheck.error, code: 'VALIDATION_ERROR' });
      }
    }

    if (qAmount.value === null) {
      return res.status(400).json({ error: 'amount query parameter is required', code: 'VALIDATION_ERROR' });
    }

    const result = convertCurrencyAmount(
      qAmount.value,
      qFrom.value || 'INR',
      qTo.value || 'USD',
      env?.currencyRates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error, code: 'VALIDATION_ERROR' });
    }

    res.setHeader('Cache-Control', 'public, max-age=1800, stale-while-revalidate=86400');
    return res.status(200).json(result);
  });

  return router;
}
