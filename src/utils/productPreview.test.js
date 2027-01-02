import { afterEach, describe, expect, it, vi } from 'vitest';
import samples from '../mocks/day05BackendApi.json';
import { buildAffiliateUrl } from './affiliate';
import { estimateProductPreview, fetchProductPreview, prepareProductUrl, productPhotoUrl } from './productPreview';

const metadata = samples.cases.parseMetadata.response.body;
const { url } = metadata.item;

function serve(body, status = 200) {
  const fetch = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe('product preview', () => {
  it('loads title, brand and INR price from the backend without sending body measurements', async () => {
    const fetch = serve(metadata);
    const { signal } = new AbortController();
    const preview = await fetchProductPreview(url, 'female', { signal });
    expect(preview).toMatchObject({ source: 'live_metadata', titleInferred: false, item: {
      title: 'Sample Cotton Midi Dress', brand: 'Sample', price: 1299, thumbnailUrl: metadata.item.thumbnailUrl,
      gender: 'female', slot: 'dress', style: 'midi_dress',
    } });
    const [path, request] = fetch.mock.calls[0];
    expect(path).toMatch(/\/api\/parse-url$/);
    expect(request).toMatchObject({ method: 'POST', signal, credentials: 'omit' });
    expect(JSON.parse(request.body)).toEqual({ url, fallbackGender: 'female' });
    const proxy = new URL(productPhotoUrl(preview.item.thumbnailUrl), 'https://example.test');
    expect(proxy.pathname).toBe('/api/image-proxy');
    expect(proxy.searchParams.get('url')).toBe(metadata.item.thumbnailUrl);
  });

  it('keeps missing fields unknown and requests a refresh only on retry', async () => {
    const fallback = samples.cases.parseFallback.response.body;
    const fetch = serve(fallback);
    const preview = await fetchProductPreview(fallback.item.url, 'male', { refresh: true });
    expect(preview).toMatchObject({ source: 'slug_fallback', titleInferred: true, item: {
      brand: null, price: null, thumbnailUrl: null, gender: 'female', style: 'midi_dress',
    } });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toHaveProperty('refresh', true);
    expect(estimateProductPreview(url, 'female').item).toMatchObject({ brand: null, price: null, thumbnailUrl: null });
  });

  it('allows a genuine zero INR price and omits unsupported currencies or unsafe images', async () => {
    serve({ ...metadata, item: { ...metadata.item, price: 0 } });
    await expect(fetchProductPreview(url, 'female')).resolves.toMatchObject({ item: { price: 0 } });
    serve({ ...metadata, source: 'hybrid', item: { ...metadata.item, price: 13, currency: 'USD', thumbnailUrl: 'data:text/html,invalid' } });
    await expect(fetchProductPreview(url, 'female')).resolves.toMatchObject({ item: { price: null, thumbnailUrl: null } });
  });

  it('handles unavailable metadata, rate limits and incompatible preview garments', async () => {
    serve({}, 503);
    await expect(fetchProductPreview(url, 'female')).rejects.toMatchObject({ status: 503 });
    serve({}, 429);
    await expect(fetchProductPreview(url, 'female')).rejects.toMatchObject({ status: 429 });
    serve({ ...metadata, item: { ...metadata.item, gender: 'male' } });
    await expect(fetchProductPreview(url, 'female')).rejects.toThrow('Invalid product preview');
  });

  it('supports AJIO with the existing partner configuration and rejects unsupported URLs', () => {
    const ajio = 'https://www.ajio.com/test/p/123';
    expect(prepareProductUrl('www.ajio.com/test/p/123#details')).toEqual({ url: ajio });
    expect(new URL(buildAffiliateUrl(ajio, 'ajio').url).searchParams.get('url')).toBe(ajio);
    expect(prepareProductUrl('https://shop.example/dress')).toHaveProperty('error');
    expect(prepareProductUrl('https://www.myntra.com:8080/buy')).toHaveProperty('error');
  });
});
