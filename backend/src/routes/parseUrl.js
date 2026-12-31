import crypto from 'node:crypto';
import express from 'express';
import { detectPlatformFromUrl } from '../services/affiliateRewriter.js';
import {
  canonicalizeProductUrl,
  fetchAndExtractMetadata,
  isSupportedRetailerPlatform,
} from '../services/metadataExtractor.js';
import { inferGarmentFromText } from '../services/slugClassifier.js';
import {
  convertCurrencyAmount,
  convertFromInr,
  formatCurrency,
  normalizeCurrencyCode,
  SUPPORTED_CURRENCIES,
} from '../services/currencyService.js';
import {
  isPlainObject,
  PLATFORM_DEFAULT_RATES,
  VALID_GENDERS,
  validateStandardHttpUrl,
} from '../utils/validators.js';

function computeParseConfidence({ metaOk, meta, inferred }) {
  let score = 35;
  if (metaOk) score += 30;
  if (meta.price !== null && meta.price !== undefined) score += 15;
  if (meta.brand) score += 10;
  if (meta.thumbnailUrl) score += 5;
  if (inferred.matchedStyle) score += 15;
  if (inferred.matchedColor) score += 5;
  score = Math.min(98, score);

  const level = score >= 75 ? 'high' : score >= 50 ? 'medium' : 'low';
  return { confidence: level, confidenceScore: score };
}

export function createParseUrlRouter({ store, env, fetchImpl, lookupFn, skipDnsCheck } = {}) {
  const router = express.Router();

  router.post('/', async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({
          error: 'Request body must be a JSON object',
          code: 'BAD_REQUEST',
        });
      }

      const urlCheck = validateStandardHttpUrl(req.body.url);
      if (!urlCheck.ok) {
        return res.status(422).json({
          error: `Invalid product URL: ${urlCheck.error}`,
          code: 'VALIDATION_ERROR',
        });
      }

      const fallbackGender = req.body.fallbackGender ?? 'female';
      if (!VALID_GENDERS.includes(fallbackGender)) {
        return res.status(422).json({
          error: 'fallbackGender must be female or male',
          code: 'VALIDATION_ERROR',
        });
      }

      const cleanUrl = canonicalizeProductUrl(urlCheck.url);
      const platform = detectPlatformFromUrl(cleanUrl);
      if (!isSupportedRetailerPlatform(platform)) {
        return res.status(422).json({
          error: 'Choose a product URL from a supported retailer (Myntra, Amazon, Flipkart, Meesho, or Ajio).',
          code: 'UNSUPPORTED_RETAILER',
        });
      }

      if (req.body.refresh !== undefined && typeof req.body.refresh !== 'boolean') {
        return res.status(422).json({
          error: 'refresh must be a boolean',
          code: 'VALIDATION_ERROR',
        });
      }
      if (req.body.convertCurrency !== undefined && typeof req.body.convertCurrency !== 'boolean') {
        return res.status(422).json({
          error: 'convertCurrency must be a boolean',
          code: 'VALIDATION_ERROR',
        });
      }
      let targetCurrency = 'INR';
      if (req.body.targetCurrency !== undefined && req.body.targetCurrency !== null) {
        const normTarget = normalizeCurrencyCode(req.body.targetCurrency);
        if (!normTarget) {
          return res.status(422).json({
            error: `targetCurrency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
            code: 'VALIDATION_ERROR',
          });
        }
        targetCurrency = normTarget;
      }

      const convertCurrency = req.body.convertCurrency === true;
      const refresh = req.body.refresh === true;
      const fxSuffix = `${convertCurrency ? '::fx' : ''}${targetCurrency !== 'INR' ? `::${targetCurrency}` : ''}`;
      const cacheKey = `${cleanUrl}::${fallbackGender}${fxSuffix}`;
      if (!refresh && store?.getCachedParsedUrl) {
        const hit = await store.getCachedParsedUrl(cacheKey);
        if (hit?.payload) {
          res.setHeader('X-Cache', 'HIT');
          return res.status(200).json({
            ...hit.payload,
            cached: true,
          });
        }
      }

      const metaResult = await fetchAndExtractMetadata(cleanUrl, {
        fetchImpl,
        lookupFn,
        skipDnsCheck: skipDnsCheck ?? (env?.nodeEnv === 'test' && !lookupFn),
      });
      const meta = metaResult.data || {};

      // Use resolved destination URL after safe redirects (e.g., amzn.to / fkrt.it short links)
      let resolvedUrl = cleanUrl;
      let resolvedPlatform = platform;
      if (metaResult.finalUrl && metaResult.finalUrl !== cleanUrl) {
        const destCheck = validateStandardHttpUrl(metaResult.finalUrl);
        if (!destCheck.ok) {
          return res.status(422).json({
            error: `Redirected destination rejected: ${destCheck.error}`,
            code: 'VALIDATION_ERROR',
          });
        }
        const destPlatform = detectPlatformFromUrl(destCheck.url);
        if (!isSupportedRetailerPlatform(destPlatform)) {
          return res.status(422).json({
            error: 'Redirected destination is not a supported retailer.',
            code: 'UNSUPPORTED_RETAILER',
          });
        }
        resolvedUrl = canonicalizeProductUrl(destCheck.url);
        resolvedPlatform = destPlatform;
      }

      const inferred = inferGarmentFromText({
        url: resolvedUrl,
        titleText: meta.title || null,
        platform: resolvedPlatform,
        fallbackGender,
      });

      const idHash = crypto.createHash('sha256').update(resolvedUrl).digest('hex').slice(0, 12);
      const title = meta.title || inferred.slugTitle;
      const warnings = [];
      let resolvedPriceInr = meta.price ?? null;
      let resolvedCurrency = meta.ignoredCurrency ? null : 'INR';
      let fxConverted = false;
      let fxSourceCurrency = null;
      let fxOriginalPrice = null;

      if (meta.ignoredCurrency && convertCurrency && meta.originalPrice !== null) {
        const fxCheck = convertCurrencyAmount(
          meta.originalPrice,
          meta.ignoredCurrency,
          'INR',
          env?.currencyRates
        );
        if (fxCheck.ok) {
          resolvedPriceInr = fxCheck.convertedAmount;
          resolvedCurrency = 'INR';
          fxConverted = true;
          fxSourceCurrency = meta.ignoredCurrency;
          fxOriginalPrice = meta.originalPrice;
          warnings.push(`Converted ${meta.ignoredCurrency} ${meta.originalPrice} to INR ${resolvedPriceInr} using configured FX rates.`);
        }
      }

      const displayPriceFields =
        targetCurrency !== 'INR' && resolvedPriceInr !== null
          ? (() => {
              const displayPrice = convertFromInr(resolvedPriceInr, targetCurrency, env?.currencyRates);
              return {
                displayCurrency: targetCurrency,
                displayPrice,
                formattedDisplayPrice: formatCurrency(displayPrice, targetCurrency),
              };
            })()
          : {};

      const item = {
        id: `parsed-${idHash}`,
        title,
        brand: meta.brand ?? null,
        platform: resolvedPlatform,
        gender: inferred.gender,
        slot: inferred.slot,
        style: inferred.style,
        color: inferred.color,
        pattern: inferred.pattern,
        price: resolvedPriceInr,
        currency: resolvedCurrency,
        ...(fxConverted ? { fxConverted: true, originalCurrency: fxSourceCurrency, originalPrice: fxOriginalPrice } : {}),
        ...displayPriceFields,
        commissionRate: PLATFORM_DEFAULT_RATES[resolvedPlatform] ?? null,
        url: resolvedUrl,
        thumbnailUrl: meta.thumbnailUrl ?? null,
        isCustom: true,
      };

      const source = metaResult.ok
        ? item.price !== null && meta.brand
          ? 'live_metadata'
          : 'hybrid'
        : 'slug_fallback';

      const { confidence, confidenceScore } = computeParseConfidence({
        metaOk: metaResult.ok,
        meta: { ...meta, price: item.price },
        inferred,
      });

      const missingFields = [];
      if (item.brand === null) missingFields.push('brand');
      if (item.price === null) missingFields.push('price');
      if (item.thumbnailUrl === null) missingFields.push('thumbnailUrl');

      if (!metaResult.ok) {
        warnings.push(`Retailer metadata unavailable (${metaResult.reason || 'blocked'}); inferred garment attributes from URL slug.`);
      }
      if (meta.ignoredCurrency && !fxConverted) {
        warnings.push(`Non-INR currency (${meta.ignoredCurrency}) omitted so INR pricing is not misrepresented.`);
      }
      if (!inferred.matchedStyle) {
        warnings.push('Garment silhouette defaulted to crew t-shirt; user can adjust slot/style before saving.');
      }

      const responsePayload = {
        item,
        source,
        confidence,
        confidenceScore,
        inferredFields: inferred.inferredFields,
        missingFields,
        warnings,
        hints: {
          brand: inferred.inferredBrand ?? null,
        },
        metadataStatus: metaResult.ok ? 'extracted' : metaResult.reason || 'unavailable',
      };

      if (store?.upsertCachedParsedUrl) {
        // Shorter TTL for slug fallback so transient retailer outages recover faster
        const baseTtl = env?.parseCacheTtlMs || 21600000;
        const ttlMs = metaResult.ok ? baseTtl : Math.min(baseTtl, 900_000);
        await store.upsertCachedParsedUrl({
          cacheKey,
          itemId: item.id,
          platform: resolvedPlatform,
          payload: responsePayload,
          source,
          confidence,
          ttlMs,
        });
      }

      res.setHeader('X-Cache', 'MISS');
      return res.status(200).json({
        ...responsePayload,
        cached: false,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
