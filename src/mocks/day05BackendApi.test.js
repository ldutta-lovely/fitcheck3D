import { describe, expect, it } from 'vitest';
import fixtures from './day05BackendApi.json';

const { cases } = fixtures;
const fixtureOrigin = 'https://fitcheck.example';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Day 5 backend reference fixtures', () => {
  it('identifies the temporary data and pins the source backend commit', () => {
    expect(fixtures.label).toBe('MOCK DATA — TEMPORARY');
    expect(fixtures.backendCommit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('contains JSON request and response pairs without credentials', () => {
    for (const { request, response } of Object.values(cases)) {
      expect(request.path).toMatch(/^\/api\//);
      expect(['GET', 'POST', 'DELETE']).toContain(request.method);
      expect(Object.keys(request)).toEqual(
        expect.arrayContaining(['method', 'path']),
      );
      expect(Object.keys(request).every(key => ['method', 'path', 'body', 'auth'].includes(key)))
        .toBe(true);
      expect([undefined, 'user', 'partner']).toContain(request.auth);
      if (request.method === 'POST') expect(request.body).toEqual(expect.any(Object));
      expect(response.body).toEqual(expect.any(Object));
    }
  });

  it.each([
    ['catalogInvalidLimit', 400, 'VALIDATION_ERROR'],
    ['parseUnsupported', 422, 'UNSUPPORTED_RETAILER'],
    ['looksSignedOut', 401, 'UNAUTHORIZED'],
    ['clickInvalid', 400, 'VALIDATION_ERROR'],
    ['clickHistoryOldPath', 404, 'NOT_FOUND'],
    ['partnerClicksSignedOut', 401, 'UNAUTHORIZED'],
    ['partnerClicksShopper', 403, 'FORBIDDEN'],
  ])('records a flat HTTP error for %s', (name, status, code) => {
    const { response } = cases[name];
    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: expect.any(String), code });
  });
});

describe('Day 5 catalog and product URL fixtures', () => {
  it('returns filtered dresses with numbered pages and INR-denominated catalog fields', () => {
    const { request, response } = cases.catalogDress;
    const query = new URL(request.path, fixtureOrigin).searchParams;
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(Number(query.get('limit')));
    expect(response.body.pagination).toMatchObject({
      page: Number(query.get('page')),
      limit: Number(query.get('limit')),
    });
    expect(response.body.pagination.totalPages).toBeGreaterThan(1);

    const [dress] = response.body.items;
    expect(dress).toMatchObject({
      id: expect.stringMatching(uuid),
      gender: query.get('gender'),
      slot: query.get('slot'),
      priceInr: expect.any(Number),
      mrpInr: expect.any(Number),
      productUrl: expect.any(String),
      affiliateUrl: expect.any(String),
      imageUrl: null,
    });
    expect(dress.productUrl).not.toBe(dress.affiliateUrl);
  });

  it('represents an empty catalog page as a successful result', () => {
    expect(cases.catalogEmpty.response).toEqual({
      status: 200,
      body: {
        items: [],
        pagination: { total: 0, page: 1, limit: 1, totalPages: 1 },
      },
    });
  });

  it('returns sourced retailer metadata with the parsed garment', () => {
    const { request, response } = cases.parseMetadata;
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      item: {
        url: request.body.url,
        slot: 'dress',
        brand: expect.any(String),
        price: expect.any(Number),
        currency: 'INR',
        thumbnailUrl: expect.any(String),
      },
      source: 'live_metadata',
      metadataStatus: 'extracted',
      missingFields: [],
      warnings: [],
    });
  });

  it('returns a usable inferred garment even when retailer metadata fails', () => {
    const { request, response } = cases.parseFallback;
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      item: {
        url: request.body.url,
        gender: request.body.fallbackGender,
        slot: 'dress',
        brand: null,
        price: null,
        thumbnailUrl: null,
      },
      source: 'slug_fallback',
      missingFields: expect.arrayContaining(['brand', 'price', 'thumbnailUrl']),
      warnings: [expect.stringContaining('Retailer metadata unavailable')],
    });
  });
});

describe('Day 5 saved looks and clicks fixtures', () => {
  it('creates an authenticated look and returns it on the offset-paginated list', () => {
    const { request, response } = cases.lookCreated;
    const { look } = response.body;
    expect(request.auth).toBe('user');
    expect(response.status).toBe(201);
    expect(look).toMatchObject({
      id: expect.stringMatching(uuid),
      profileId: null,
      name: request.body.name,
      activeOutfitMode: 'dress',
      dressItem: request.body.dressItem,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(cases.looksListed.response).toEqual({
      status: 200,
      body: { looks: [look], total: 1, limit: 1, offset: 0 },
    });
  });

  it('returns the deleted look ID in a 200 response', () => {
    const { request, response } = cases.lookDeleted;
    const { id } = cases.lookCreated.response.body.look;
    expect(request).toMatchObject({ method: 'DELETE', path: `/api/looks/${id}`, auth: 'user' });
    expect(response).toEqual({ status: 200, body: { deleted: true, id } });
  });

  it('accepts an anonymous outbound click with a server-assigned tracking ID', () => {
    const { request, response } = cases.clickRecorded;
    expect(request.auth).toBeUndefined();
    expect(response.status).toBe(201);
    expect(response.body.click).toMatchObject({
      id: expect.stringMatching(uuid),
      userId: null,
      itemRef: request.body.itemRef,
      priceInr: request.body.priceInr,
      recommendedSize: request.body.recommendedSize,
      targetUrl: request.body.targetUrl,
      subId: expect.stringMatching(/^fc_/),
    });
    expect(cases.clickInvalid.response.body.details)
      .toEqual([expect.stringContaining('targetUrl')]);
  });

  it('returns the partner projection with offset pagination and omits network identifiers', () => {
    const { request, response } = cases.partnerClicksListed;
    const { id, subId } = cases.clickRecorded.response.body.click;
    expect(request).toMatchObject({ method: 'GET', path: '/api/partner/clicks?limit=1&offset=0', auth: 'partner' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 1, limit: 1, offset: 0 });
    expect(response.body.clicks).toHaveLength(1);
    const [click] = response.body.clicks;
    expect(click).toMatchObject({ id, subId });
    expect(click).not.toHaveProperty('ipHash');
    expect(click).not.toHaveProperty('userAgent');
  });
});
