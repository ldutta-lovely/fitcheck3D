import { GARMENT_STYLES, PATTERNS, PLATFORMS } from '../types/schema';
import { isValidProductUrl } from './affiliate';
import { apiOrigin } from './apiOrigin';

export const CATALOG_PAGE_SIZE = 24;

const catalogPath = `${apiOrigin}/api/catalog`;
const chartRegions = { top: ['chest', 'waist'], bottom: ['waist', 'hip'], dress: ['chest', 'waist', 'hip'] };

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
    sizeChartBrand: typeof raw.sizeChartBrand === 'string' ? raw.sizeChartBrand.trim() : '',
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

export async function restoreCatalogMetadata(item, signal) {
  const product = await fetchCatalogItem(item.id, { gender: item.gender, slot: item.slot, signal });
  if (product.url !== item.url || product.platform !== item.platform) return item;
  return {
    ...item,
    sizeChartBrand: product.sizeChartBrand,
    affiliateUrl: product.affiliateUrl,
    affiliateMethod: product.affiliateMethod,
    commissionRate: product.commissionRate,
  };
}

export async function fetchSizeCharts(gender, signal) {
  const payload = await fetchJson(`${apiOrigin}/api/size-charts?${new URLSearchParams({ gender })}`, signal);
  if (!Array.isArray(payload?.rows)) throw new Error('Invalid size charts response');

  const charts = new Map();
  for (const raw of payload.rows) {
    if (raw?.gender !== gender || !Object.hasOwn(chartRegions, raw.slot)
      || typeof raw.brand !== 'string' || !raw.brand.trim()
      || typeof raw.sizeLabel !== 'string' || !raw.sizeLabel.trim()) continue;

    const ranges = Object.fromEntries(['chest', 'waist', 'hip'].map(region => {
      const min = raw[`${region}MinCm`];
      const max = raw[`${region}MaxCm`];
      return [region, Number.isFinite(min) && min > 0 && Number.isFinite(max) && max >= min
        ? [min, max] : null];
    }));
    if (chartRegions[raw.slot].some(region => !ranges[region])) continue;

    const brand = raw.brand.trim();
    const key = `${raw.slot}:${brand.toLowerCase()}`;
    if (!charts.has(key)) {
      charts.set(key, {
        brand,
        sourceUrl: /^https:\/\//i.test(raw.sourceUrl) ? publicUrl(raw.sourceUrl) : null,
        rows: [],
      });
    }
    charts.get(key).rows.push({ size: raw.sizeLabel.trim(), ranges });
  }
  for (const [key, chart] of charts) {
    const region = chartRegions[key.split(':', 1)[0]][0];
    chart.rows.sort((a, b) => a.ranges[region][0] - b.ranges[region][0]);
  }
  return charts;
}
