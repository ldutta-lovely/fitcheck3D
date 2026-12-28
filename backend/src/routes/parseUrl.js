import crypto from 'node:crypto';
import express from 'express';
import { detectPlatformFromUrl } from '../services/affiliateRewriter.js';
import {
  canonicalizeProductUrl,
  fetchAndExtractMetadata,
  isSupportedRetailerPlatform,
} from '../services/metadataExtractor.js';
import {
  isPlainObject,
  PLATFORM_DEFAULT_RATES,
  VALID_GENDERS,
  validateHttpUrl,
} from '../utils/validators.js';

export function createParseUrlRouter({ fetchImpl } = {}) {
  const router = express.Router();

  router.post('/', async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({
          error: 'Request body must be a JSON object',
          code: 'BAD_REQUEST',
        });
      }

      const urlCheck = validateHttpUrl(req.body.url);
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

      const metaResult = await fetchAndExtractMetadata(cleanUrl, { fetchImpl });
      const meta = metaResult.data || {};

      const idHash = crypto.createHash('sha256').update(cleanUrl).digest('hex').slice(0, 12);
      const item = {
        id: `parsed-${idHash}`,
        title: meta.title || `${platform.charAt(0).toUpperCase() + platform.slice(1)} Product`,
        brand: meta.brand ?? null,
        platform,
        gender: fallbackGender,
        slot: 'top',
        style: 'tshirt',
        color: '#4b6e8c',
        pattern: 'cotton',
        price: meta.price ?? null,
        currency: 'INR',
        commissionRate: PLATFORM_DEFAULT_RATES[platform] ?? null,
        url: cleanUrl,
        thumbnailUrl: meta.thumbnailUrl ?? null,
        isCustom: true,
      };

      return res.status(200).json({
        item,
        source: metaResult.ok ? 'live_metadata' : 'url_only',
        metadataStatus: metaResult.ok ? 'extracted' : metaResult.reason || 'unavailable',
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
