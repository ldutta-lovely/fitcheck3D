import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from '../mocks/day05BackendApi.json';
import { getItemPurchaseLink } from './affiliate';
import { catalogUrl, fetchCatalogItem, fetchCatalogPage, fetchSizeCharts, restoreCatalogMetadata } from './catalogApi';

const options = { gender: 'female', page: 1 };
const requestUrl = '/api/catalog?gender=female&page=1&limit=24';
const dressPage = fixture.cases.catalogDress.response.body;

function serve(body, status = 200) {
  const request = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', request);
  return request;
}

afterEach(() => vi.unstubAllGlobals());

describe('live catalog API', () => {
  it('encodes the filters and only includes the backend search and paging fields', () => {
    const url = catalogUrl({ gender: 'male', platform: 'amazon', slot: 'top', query: 'H&M + linen', page: 2 });
    expect(Object.fromEntries(new URL(url, 'https://example.com').searchParams)).toEqual({
      gender: 'male', platform: 'amazon', slot: 'top', q: 'H&M + linen', page: '2', limit: '24',
    });
    expect(catalogUrl({ ...options, platform: 'all', slot: 'all', query: '' }).endsWith(requestUrl)).toBe(true);
  });

  it('maps a backend dress into the studio item shape and retains the backend purchase link', async () => {
    const request = serve(dressPage);
    const { signal } = new AbortController();
    const { items: [item], pagination } = await fetchCatalogPage(requestUrl, { ...options, signal });
    const [raw] = dressPage.items;
    expect(request).toHaveBeenCalledWith(requestUrl, { headers: { Accept: 'application/json' }, signal });
    expect(pagination).toEqual(dressPage.pagination);
    expect(item).toMatchObject({
      id: raw.id, gender: 'female', slot: 'dress', style: 'midi_dress',
      price: raw.priceInr, mrp: raw.mrpInr, url: raw.productUrl, thumbnailUrl: null, sizeChartBrand: 'H&M',
    });
    expect(getItemPurchaseLink(item)).toEqual({ url: raw.affiliateUrl, method: raw.affiliateMethod });
  });

  it('handles null display fields and unsafe optional links without replacing the product price', async () => {
    const raw = {
      ...dressPage.items[0], priceInr: 0, brand: null, fabric: null, rating: null, mrpInr: null,
      imageUrl: 'https://user:password@example.com/image.png', affiliateUrl: 'javascript:alert(0)',
      affiliateMethod: null,
    };
    serve({ ...dressPage, items: [raw] });
    const { items: [item] } = await fetchCatalogPage(requestUrl, options);
    expect(item).toMatchObject({
      price: 0, brand: '', fabric: '', rating: null, mrp: null, thumbnailUrl: null, affiliateUrl: raw.productUrl,
    });
  });

  it('restores a shared catalog item only in its matching studio slot', async () => {
    const [raw] = dressPage.items;
    const request = serve({ item: raw });
    await expect(fetchCatalogItem(raw.id, { gender: 'female', slot: 'dress' }))
      .resolves.toMatchObject({ id: raw.id, style: 'midi_dress' });
    expect(request.mock.calls[0][0]).toMatch(new RegExp(`/api/catalog/${raw.id}$`));
    await expect(fetchCatalogItem(raw.id, { gender: 'female', slot: 'bottom' }))
      .rejects.toThrow('Unexpected catalog item');
  });

  it('restores chart and purchase metadata while preserving an edited saved garment', async () => {
    const [raw] = dressPage.items;
    const saved = {
      id: raw.id, gender: raw.gender, slot: 'dress', style: 'mini_dress', color: '#1e3a5f',
      url: raw.productUrl, platform: raw.platform, price: 999, customImage: 'local-photo',
    };
    expect(getItemPurchaseLink(saved)).toEqual({ url: raw.productUrl, method: 'Retailer link', tracked: false });
    serve({ item: { ...raw, sizeChartBrand: 'Standard' } });
    const restored = await restoreCatalogMetadata(saved);
    expect(restored).toEqual({ ...saved, sizeChartBrand: 'Standard', affiliateUrl: raw.affiliateUrl,
      affiliateMethod: raw.affiliateMethod, commissionRate: raw.commissionRate });
    expect(getItemPurchaseLink(restored).url).toBe(raw.affiliateUrl);

    serve({ item: { ...raw, productUrl: 'https://www.myntra.com/replacement' } });
    await expect(restoreCatalogMetadata(saved)).resolves.toBe(saved);
  });

  it('distinguishes an empty page, a request error, and a response with the wrong avatar', async () => {
    serve(fixture.cases.catalogEmpty.response.body);
    await expect(fetchCatalogPage(requestUrl, options)).resolves.toMatchObject({ items: [], pagination: { total: 0 } });
    serve({ error: 'Unavailable' }, 503);
    await expect(fetchCatalogPage(requestUrl, options)).rejects.toThrow('HTTP 503');
    serve(dressPage);
    await expect(fetchCatalogPage(requestUrl, { ...options, gender: 'male' })).rejects.toThrow('Invalid catalog item');
  });
});

describe('public size charts', () => {
  it('scopes and sorts rows and omits incomplete sizing data and unsafe chart links', async () => {
    const medium = {
      brand: 'Anouk', gender: 'female', slot: 'top', sizeLabel: 'M',
      chestMinCm: 91, chestMaxCm: 96, waistMinCm: 76, waistMaxCm: 81,
      sourceUrl: 'javascript:alert(0)',
    };
    const small = { ...medium, sizeLabel: 'S', chestMinCm: 86, chestMaxCm: 90, waistMinCm: 71, waistMaxCm: 75 };
    const request = serve({ rows: [medium, small, { ...medium, gender: 'male' }, { ...medium, brand: 'Libas', chestMaxCm: null }] });
    const { signal } = new AbortController();
    const charts = await fetchSizeCharts('female', signal);
    expect(request.mock.calls[0][0]).toMatch(/\/api\/size-charts\?gender=female$/);
    expect(request.mock.calls[0][1].signal).toBe(signal);
    expect(charts).toEqual(new Map([['top:anouk', {
      brand: 'Anouk', sourceUrl: null, rows: [
        { size: 'S', ranges: { chest: [86, 90], waist: [71, 75], hip: null } },
        { size: 'M', ranges: { chest: [91, 96], waist: [76, 81], hip: null } },
      ],
    }]]));
  });
});
