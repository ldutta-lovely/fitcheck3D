import { GARMENT_STYLES, PATTERNS, PLATFORMS } from '../types/schema';
import { isValidProductUrl } from './affiliate';

export const CATALOG_PAGE_SIZE = 24;

const catalogPath = `${(import.meta.env.VITE_CATALOG_API_ORIGIN || '').trim().replace(/\/+$/, '')}/api/catalog`;

export function catalogUrl({ gender, platform, slot, query, page }) {
  const params = new URLSearchParams({ gender, page, limit: CATALOG_PAGE_SIZE });
  if (platform !== 'all') params.set('platform', platform);
  if (slot !== 'all') params.set('slot', slot);
  if (query) params.set('q', query);
  return `${catalogPath}?${params}`;
}

function publicUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value) && isValidProductUrl(value)
    ? value
    : null;
}

function positiveOrZero(value) {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function normalizeItem(raw, gender) {
  const { slot, style } = raw ?? {};
  const url = publicUrl(raw?.productUrl);
  const price = positiveOrZero(raw?.priceInr);
  const styles = Object.hasOwn(GARMENT_STYLES, slot) ? GARMENT_STYLES[slot] : [];
  const knownStyle = styles.some(option => option.id === style && (!option.gender || option.gender === gender));
  if (typeof raw?.id !== 'string' || !raw.id.trim() || typeof raw.title !== 'string'
    || !raw.title.trim() || raw.gender !== gender || !knownStyle || !url || price === null) {
    throw new Error('Invalid catalog item');
  }

  return {
    id: raw.id,
    title: raw.title,
    gender,
    slot,
    style,
    url,
    price,
    brand: typeof raw.brand === 'string' ? raw.brand : '',
    fabric: typeof raw.fabric === 'string' ? raw.fabric : '',
    platform: Object.hasOwn(PLATFORMS, raw.platform) ? raw.platform : 'other',
    color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#4b6e8c',
    pattern: PATTERNS.some(option => option.id === raw.pattern) ? raw.pattern : 'cotton',
    rating: Number.isFinite(raw.rating) && raw.rating >= 0 && raw.rating <= 5 ? raw.rating : null,
    commissionRate: Number.isFinite(raw.commissionRate) && raw.commissionRate >= 0 && raw.commissionRate <= 100
      ? raw.commissionRate : 0,
    mrp: positiveOrZero(raw.mrpInr),
    thumbnailUrl: publicUrl(raw.imageUrl),
    affiliateUrl: publicUrl(raw.affiliateUrl) || url,
    affiliateMethod: typeof raw.affiliateMethod === 'string' ? raw.affiliateMethod : null,
  };
}

async function fetchJson(url, signal) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Catalog returned HTTP ${response.status}`);
  return response.json();
}

export async function fetchCatalogPage(url, { gender, page, signal }) {
  const payload = await fetchJson(url, signal);
  const { items, pagination } = payload ?? {};
  if (!Array.isArray(items) || pagination?.page !== page
    || !Number.isInteger(pagination.total) || pagination.total < 0
    || !Number.isInteger(pagination.totalPages) || pagination.totalPages < 0) {
    throw new Error('Invalid catalog response');
  }
  return { items: items.map(item => normalizeItem(item, gender)), pagination };
}

export async function fetchCatalogItem(id, { gender, slot, signal }) {
  const payload = await fetchJson(`${catalogPath}/${encodeURIComponent(id)}`, signal);
  const item = normalizeItem(payload?.item, gender);
  if (item.id !== id || item.slot !== slot) throw new Error('Unexpected catalog item');
  return item;
}
