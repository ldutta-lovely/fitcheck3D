/**
 * Day 11 & 14: HTML OpenGraph & JSON-LD metadata extractor for retailer product URLs.
 */
import { safeFetchWithRedirects } from '../utils/ssrfGuard.js';

const ALLOWED_RETAILER_PLATFORMS = new Set(['myntra', 'amazon', 'flipkart', 'meesho', 'ajio']);

export function isSupportedRetailerPlatform(platform) {
  return ALLOWED_RETAILER_PLATFORMS.has(platform);
}

export function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTagAttributes(attrString) {
  const attrs = {};
  const attrRe = /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = attrRe.exec(attrString)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

function extractMetaTags(html) {
  const map = new Map();
  const metaRe = /<meta\b([^>]*?)\/?>/gi;
  let match;
  while ((match = metaRe.exec(html)) !== null) {
    const attrs = parseTagAttributes(match[1]);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase().trim();
    const content = attrs.content;
    if (key && content && !map.has(key)) {
      map.set(key, content);
    }
  }
  return map;
}

function findProductNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) findProductNodes(item, out);
    return out;
  }
  const t = node['@type'];
  const types = Array.isArray(t) ? t : t ? [t] : [];
  if (types.some((x) => /^(?:https?:\/\/schema\.org\/)?product$/i.test(String(x).trim()))) {
    out.push(node);
  }
  if (Array.isArray(node['@graph'])) {
    findProductNodes(node['@graph'], out);
  }
  return out;
}

function extractJsonLdProduct(html) {
  const scriptRe = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    const raw = (match[1] || '').trim();
    if (!raw || raw.length > 262144) continue;
    try {
      const parsed = JSON.parse(raw);
      const products = findProductNodes(parsed);
      if (products.length > 0) {
        return products[0];
      }
    } catch {
      // Ignore malformed retailer JSON-LD blocks
    }
  }
  return null;
}

function parsePriceNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  }
  const cleaned = String(raw).replace(/,/g, '').match(/\d+(?:\.\d{1,2})?/);
  if (!cleaned) return null;
  const val = Number(cleaned[0]);
  return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : null;
}

function sanitizeImageUrl(raw, baseUrl = null) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'https:') return null;
    if (resolved.username || resolved.password) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function cleanRetailerTitle(rawTitle) {
  if (!rawTitle) return null;
  return rawTitle
    .replace(/\s*[-|:]\s*(?:Myntra|Amazon\.in|Amazon\.com|Flipkart(?:\.com)?|Meesho|Ajio(?:\.com)?)\s*$/i, '')
    .replace(/^(?:Buy\s+)/i, '')
    .replace(/\s+Online\s*$/i, '')
    .trim();
}

export function canonicalizeProductUrl(rawUrl) {
  const u = new URL(rawUrl);
  const trackingParams = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'fbclid', 'gclid', 'srsltid', 'ref', 'ref_', 'tag', 'linkCode',
  ];
  for (const key of trackingParams) {
    u.searchParams.delete(key);
  }
  u.searchParams.sort();
  u.hash = '';
  return u.toString();
}

export function extractMetadataFromHtml(html, baseUrl = null) {
  if (!html || typeof html !== 'string') {
    return { title: null, brand: null, price: null, thumbnailUrl: null, description: null };
  }

  const meta = extractMetaTags(html);
  const ld = extractJsonLdProduct(html);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitleTag = titleMatch ? decodeHtmlEntities(titleMatch[1]) : null;

  const ldName = ld?.name ? decodeHtmlEntities(String(ld.name)) : null;
  const ogTitle = meta.get('og:title') || meta.get('twitter:title') || null;
  const rawPickedTitle = ldName || ogTitle || rawTitleTag || null;
  const title = cleanRetailerTitle(rawPickedTitle);

  let brand = null;
  if (ld?.brand) {
    brand = typeof ld.brand === 'string'
      ? decodeHtmlEntities(ld.brand)
      : ld.brand?.name
      ? decodeHtmlEntities(String(ld.brand.name))
      : null;
  }
  if (!brand) {
    brand = meta.get('product:brand') || meta.get('og:brand') || meta.get('brand') || null;
  }

  let offer = ld?.offers;
  if (Array.isArray(offer)) offer = offer[0];
  if (offer?.offers && Array.isArray(offer.offers)) offer = offer.offers[0];
  const rawCurrency =
    offer?.priceCurrency ||
    meta.get('product:price:currency') ||
    meta.get('og:price:currency') ||
    null;
  const priceCurrency = rawCurrency ? String(rawCurrency).trim().toUpperCase() : null;
  const parsedPrice =
    parsePriceNumber(offer?.price ?? offer?.lowPrice) ??
    parsePriceNumber(meta.get('product:price:amount') || meta.get('og:price:amount') || meta.get('price'));
  const currencyRejected = Boolean(priceCurrency && priceCurrency !== 'INR' && parsedPrice !== null);
  const price = currencyRejected ? null : parsedPrice;

  let ldImage = null;
  if (typeof ld?.image === 'string') ldImage = ld.image;
  else if (Array.isArray(ld?.image)) ldImage = typeof ld.image[0] === 'string' ? ld.image[0] : ld.image[0]?.url;
  else if (ld?.image?.url) ldImage = ld.image.url;

  const thumbnailUrl = sanitizeImageUrl(
    ldImage || meta.get('og:image:secure_url') || meta.get('og:image') || meta.get('twitter:image'),
    baseUrl
  );

  const description =
    (ld?.description ? decodeHtmlEntities(String(ld.description)) : null) ||
    meta.get('og:description') ||
    meta.get('description') ||
    null;

  return {
    title: title ? title.slice(0, 200) : null,
    brand: brand ? brand.slice(0, 80) : null,
    price,
    ignoredCurrency: currencyRejected ? priceCurrency : null,
    originalPrice: parsedPrice,
    originalCurrency: parsedPrice !== null ? priceCurrency || 'INR' : null,
    thumbnailUrl,
    description: description ? description.slice(0, 400) : null,
  };
}

async function readBoundedText(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const excess = total - maxBytes;
        chunks.push(value.subarray(0, Math.max(0, value.byteLength - excess)));
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * Fetches retailer HTML safely with timeout and bounded body size, returning extracted metadata.
 */
export async function fetchAndExtractMetadata(
  url,
  { fetchImpl = globalThis.fetch, lookupFn, skipDnsCheck = false, timeoutMs = 5000, maxBytes = 1048576 } = {}
) {
  const fetchResult = await safeFetchWithRedirects(url, {
    fetchImpl,
    lookupFn,
    skipDnsCheck,
    timeoutMs,
    maxRedirects: 3,
    headers: {
      'User-Agent': 'FitCheck3DBot/1.0 (+https://fitcheck3d.example)',
      Accept: 'text/html,application/xhtml+xml',
    },
  });

  if (!fetchResult.ok) {
    return {
      ok: false,
      reason: fetchResult.reason || 'FETCH_ERROR',
      error: fetchResult.error,
    };
  }

  const res = fetchResult.response;
  const finalUrl = fetchResult.finalUrl || url;
  if (!res.ok) {
    return { ok: false, reason: `HTTP_${res.status}`, status: res.status, finalUrl };
  }

  const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
  if (ct && !ct.includes('text/html') && !ct.includes('application/xhtml+xml')) {
    return { ok: false, reason: 'NON_HTML_RESPONSE', status: res.status, finalUrl };
  }

  const html = await readBoundedText(res, maxBytes);
  const extracted = extractMetadataFromHtml(html, finalUrl);
  return {
    ok: Boolean(extracted.title || extracted.price !== null || extracted.thumbnailUrl),
    status: res.status,
    finalUrl,
    data: extracted,
  };
}
