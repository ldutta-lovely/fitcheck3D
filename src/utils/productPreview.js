import { GARMENT_STYLES, PATTERNS } from '../types/schema';
import { detectPlatform, isValidProductUrl, normalizeUrl, parseProductUrl } from './affiliate';
import { apiOrigin } from './apiOrigin';

const supportedStores = 'Myntra, Amazon, Flipkart, Meesho, or AJIO';
const sources = ['live_metadata', 'hybrid', 'slug_fallback'];

export function prepareProductUrl(input) {
  const url = normalizeUrl(input);
  if (!url || url.length > 2048 || !isValidProductUrl(url)) {
    return { error: `Enter a valid product link from ${supportedStores}.` };
  }
  const parsed = new URL(url);
  if (!['', '80', '443'].includes(parsed.port) || detectPlatform(url) === 'other') {
    return { error: `Choose a product link from ${supportedStores}.` };
  }
  parsed.hash = '';
  return { url: parsed.href };
}

export function productPhotoUrl(thumbnailUrl) {
  if (typeof thumbnailUrl !== 'string' || !/^https?:\/\//i.test(thumbnailUrl) || !isValidProductUrl(thumbnailUrl)) return null;
  return `${apiOrigin}/api/image-proxy?${new URLSearchParams({ url: thumbnailUrl })}`;
}

export async function fetchProductPreview(url, fallbackGender, { signal, refresh = false } = {}) {
  const response = await fetch(`${apiOrigin}/api/parse-url`, {
    method: 'POST', signal, credentials: 'omit', redirect: 'error',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, fallbackGender, ...(refresh ? { refresh: true } : {}) }),
  });
  if (!response.ok) {
    const error = new Error(response.status === 429
      ? 'Too many lookups. Wait a moment and try again.'
      : response.status === 422 ? 'The retailer link could not be accepted. Check the product URL.'
      : 'The preview service couldn’t load this product. Try again.');
    error.status = response.status;
    throw error;
  }

  const data = await response.json();
  const raw = data?.item;
  const link = prepareProductUrl(raw?.url);
  const styles = Object.hasOwn(GARMENT_STYLES, raw?.slot) ? GARMENT_STYLES[raw.slot] : [];
  if (!sources.includes(data?.source) || !link.url || detectPlatform(link.url) !== raw.platform
    || !['female', 'male'].includes(raw.gender) || typeof raw.id !== 'string' || !raw.id.trim()
    || typeof raw.title !== 'string' || !raw.title.trim()
    || !styles.some(style => style.id === raw.style && (!style.gender || style.gender === raw.gender))) {
    throw new Error('Invalid product preview');
  }

  const price = raw.currency === 'INR' && Number.isFinite(raw.price) && raw.price >= 0 ? raw.price : null;
  const isEstimate = data.source === 'slug_fallback';
  return {
    source: data.source,
    titleInferred: isEstimate || (Array.isArray(data.inferredFields) && data.inferredFields.includes('title')),
    inferredBrand: typeof data.hints?.brand === 'string' ? data.hints.brand.trim() : '',
    item: {
      id: raw.id,
      url: link.url,
      title: raw.title.trim(),
      brand: !isEstimate && typeof raw.brand === 'string' ? raw.brand.trim() || null : null,
      price: isEstimate ? null : price,
      thumbnailUrl: !isEstimate && productPhotoUrl(raw.thumbnailUrl) ? raw.thumbnailUrl : null,
      gender: raw.gender,
      slot: raw.slot,
      style: raw.style,
      platform: raw.platform,
      color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#4b6e8c',
      pattern: PATTERNS.some(pattern => pattern.id === raw.pattern) ? raw.pattern : 'cotton',
      commissionRate: Number.isFinite(raw.commissionRate) && raw.commissionRate >= 0 && raw.commissionRate <= 100
        ? raw.commissionRate : null,
      isCustom: true,
    },
  };
}

export function estimateProductPreview(url, gender) {
  return {
    source: 'slug_fallback',
    item: { ...parseProductUrl(url, gender), brand: null, price: null, thumbnailUrl: null },
  };
}
