import { describe, expect, it } from 'vitest';
import {
  getMockResponse,
  listMockExamples,
} from './day05Api.js';

describe('Day 5 API fixture registry', () => {
  it('contains 29 response fixtures', () => {
    expect(listMockExamples()).toHaveLength(29);
  });

  it('contains unique fixture names', () => {
    const names = listMockExamples();
    expect(new Set(names).size).toBe(names.length);
  });

  it('rejects unknown fixture names', () => {
    expect(() => getMockResponse('unknown'))
      .toThrow('Unknown Day 5 fixture');
  });

  it('rejects inherited object property names', () => {
    expect(() => getMockResponse('toString'))
      .toThrow('Unknown Day 5 fixture');
  });

  it('returns a valid response envelope for every fixture', () => {
    for (const name of listMockExamples()) {
      const response = getMockResponse(name);

      expect(Object.keys(response).sort())
        .toEqual(['body', 'status']);

      expect(Number.isInteger(response.status))
        .toBe(true);

      expect(response.status).toBeGreaterThanOrEqual(200);
      expect(response.status).toBeLessThan(600);
    }
  });

  it('contains 12 success and 17 error fixtures', () => {
    const responses = listMockExamples().map(getMockResponse);

    expect(responses.filter(r => r.status < 300))
      .toHaveLength(12);

    expect(responses.filter(r => r.status >= 400))
      .toHaveLength(17);
  });
});

describe('Day 5 catalog contract', () => {
  const response = getMockResponse('GET /api/catalog');
  const item = response.body.items[0];

  it('returns HTTP 200', () => {
    expect(response.status).toBe(200);
  });

  it('returns a paginated response', () => {
    expect(Array.isArray(response.body.items)).toBe(true);
    expect(response.body.nextCursor).toBeNull();
  });

  it('contains every required catalog field', () => {
    const fields = [
      'id', 'title', 'brand', 'platform',
      'gender', 'slot', 'style', 'color',
      'pattern', 'price', 'currency',
      'commissionRate', 'url', 'thumbnailUrl',
      'fabric', 'mrp', 'rating',
    ];

    for (const field of fields) {
      expect(item).toHaveProperty(field);
    }
  });

  it('supports existing frontend string operations', () => {
    expect(item.brand.toLowerCase()).toBe('demo brand');
    expect(item.fabric.toLowerCase()).toBe('cotton');
    expect(typeof item.title.toLowerCase()).toBe('string');
  });

  it('provides a valid numeric catalog price', () => {
    expect(Number.isFinite(item.price)).toBe(true);
    expect(item.price).toBeGreaterThanOrEqual(0);
    expect(typeof item.price.toLocaleString('en-IN'))
      .toBe('string');
  });

  it('uses INR currency', () => {
    expect(item.currency).toBe('INR');
  });

  it('uses a valid hexadecimal color', () => {
    expect(item.color).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('provides a valid commission percentage', () => {
    expect(item.commissionRate).toBeGreaterThanOrEqual(0);
    expect(item.commissionRate).toBeLessThanOrEqual(100);
  });

  it('provides a valid rating', () => {
    expect(item.rating).toBeGreaterThanOrEqual(0);
    expect(item.rating).toBeLessThanOrEqual(5);
  });

  it('provides an absolute product URL', () => {
    const url = new URL(item.url);
    expect(url.protocol).toBe('https:');
    expect(url.hostname).toBe('www.myntra.com');
  });

  it('allows a missing thumbnail', () => {
    expect(item.thumbnailUrl).toBeNull();
  });

  it('returns an empty catalog successfully', () => {
    expect(getMockResponse('catalog:empty')).toEqual({
      status: 200,
      body: {
        items: [],
        nextCursor: null,
      },
    });
  });

  it('represents invalid pagination as HTTP 400', () => {
    const result = getMockResponse('catalog:invalid-limit');

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('INVALID_PAGINATION');
  });
});

describe('Day 5 parsed product contract', () => {
  const response = getMockResponse('POST /api/parse-url');
  const item = response.body.item;

  it('returns HTTP 200', () => {
    expect(response.status).toBe(200);
  });

  it('contains every required base product field', () => {
    const fields = [
      'id', 'title', 'brand', 'platform',
      'gender', 'slot', 'style', 'color',
      'pattern', 'price', 'currency',
      'commissionRate', 'url', 'thumbnailUrl',
    ];

    for (const field of fields) {
      expect(item).toHaveProperty(field);
    }
  });

  it('identifies imported products as custom', () => {
    expect(item.isCustom).toBe(true);
  });

  it('uses a distinct imported product identifier', () => {
    const catalog = getMockResponse('GET /api/catalog');
    expect(item.id).not.toBe(catalog.body.items[0].id);
    expect(item.id.length).toBeGreaterThan(0);
  });

  it('preserves unavailable product information as null', () => {
    expect(item.brand).toBeNull();
    expect(item.price).toBeNull();
    expect(item.commissionRate).toBeNull();
    expect(item.thumbnailUrl).toBeNull();
  });

  it('preserves garment classification', () => {
    expect(item.gender).toBe('female');
    expect(item.slot).toBe('top');
    expect(item.style).toBe('kurta');
    expect(item.pattern).toBe('blockprint');
  });

  it('does not include uploaded image data', () => {
    expect(item).not.toHaveProperty('customImage');
  });

  it('represents unsupported retailers as HTTP 422', () => {
    const result = getMockResponse('parse-url:unsupported');

    expect(result.status).toBe(422);
    expect(result.body.error.code).toBe('UNSUPPORTED_RETAILER');
  });

  it('represents invalid URLs as HTTP 422', () => {
    const result = getMockResponse('parse-url:invalid');

    expect(result.status).toBe(422);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('represents rate limiting as HTTP 429', () => {
    expect(getMockResponse('parse-url:rate-limited').status)
      .toBe(429);
  });

  it('represents upstream failures as HTTP 502', () => {
    expect(getMockResponse('parse-url:upstream-failure').status)
      .toBe(502);
  });

  it('represents retailer timeouts as HTTP 504', () => {
    expect(getMockResponse('parse-url:timeout').status)
      .toBe(504);
  });
});

describe('Day 5 saved look contract', () => {
  const response = getMockResponse('POST /api/looks');
  const look = response.body.look;

  it('represents look creation as HTTP 201', () => {
    expect(response.status).toBe(201);
  });

  it('contains every required saved look field', () => {
    const fields = [
      'id', 'clientId', 'name', 'swatch',
      'gender', 'heightCm', 'weightKg', 'shape',
      'skinToneId', 'fitPref', 'customMeasurements',
      'activeOutfitMode', 'topItem', 'bottomItem',
      'dressItem', 'createdAt',
    ];

    for (const field of fields) {
      expect(look).toHaveProperty(field);
    }
  });

  it('provides distinct persistent and client identifiers', () => {
    expect(look.id.length).toBeGreaterThan(0);
    expect(look.clientId.length).toBeGreaterThan(0);
    expect(look.id).not.toBe(look.clientId);
  });

  it('contains a valid height', () => {
    expect(look.heightCm).toBeGreaterThanOrEqual(122);
    expect(look.heightCm).toBeLessThanOrEqual(198);
  });

  it('contains a valid weight', () => {
    expect(look.weightKg).toBeGreaterThanOrEqual(35);
    expect(look.weightKg).toBeLessThanOrEqual(150);
  });

  it('contains compatible body configuration', () => {
    expect(look.gender).toBe('female');
    expect(look.shape).toBe('balanced');
    expect(look.skinToneId).toBe('wheatish');
    expect(look.fitPref).toBe('regular');
  });

  it('allows absent custom measurements', () => {
    expect(look.customMeasurements).toBeNull();
  });

  it('preserves a valid garment snapshot', () => {
    const catalog = getMockResponse('GET /api/catalog');

    expect(look.topItem).toEqual(catalog.body.items[0]);
    expect(look.topItem.slot).toBe('top');
    expect(look.topItem.gender).toBe(look.gender);
  });

  it('supports a separates outfit with one garment', () => {
    expect(look.activeOutfitMode).toBe('separates');
    expect(look.topItem).not.toBeNull();
    expect(look.bottomItem).toBeNull();
    expect(look.dressItem).toBeNull();
  });

  it('contains a Unix millisecond timestamp', () => {
    expect(Number.isInteger(look.createdAt)).toBe(true);
    expect(look.createdAt).toBeGreaterThan(1_000_000_000_000);
  });

  it('does not include raw garment images', () => {
    expect(look).not.toHaveProperty('customImage');
    expect(look.topItem).not.toHaveProperty('customImage');
    expect(JSON.stringify(look)).not.toContain('data:image/');
  });

  it('returns the saved look in list responses', () => {
    const result = getMockResponse('GET /api/looks');

    expect(result.status).toBe(200);
    expect(result.body.items).toEqual([look]);
    expect(result.body.nextCursor).toBeNull();
  });

  it('represents duplicate saves with the original look', () => {
    const result = getMockResponse('looks:duplicate');

    expect(result.status).toBe(200);
    expect(result.body.look).toEqual(look);
  });

  it('returns an empty saved look list', () => {
    const result = getMockResponse('looks:empty');

    expect(result.status).toBe(200);
    expect(result.body.items).toEqual([]);
    expect(result.body.nextCursor).toBeNull();
  });

  it('represents successful deletion without a body', () => {
    expect(
      getMockResponse('DELETE /api/looks/look-demo-001'),
    ).toEqual({
      status: 204,
      body: null,
    });
  });

  it('represents missing authentication as HTTP 401', () => {
    expect(getMockResponse('looks:unauthenticated').status)
      .toBe(401);
  });

  it('represents missing or inaccessible looks as HTTP 404', () => {
    const result = getMockResponse('looks:not-found');

    expect(result.status).toBe(404);
    expect(result.body.error.code).toBe('LOOK_NOT_FOUND');
    expect(result.body).not.toHaveProperty('look');
  });

  it('represents identifier conflicts as HTTP 409', () => {
    expect(getMockResponse('looks:conflict').status)
      .toBe(409);
  });

  it('represents invalid look data as HTTP 422', () => {
    expect(getMockResponse('looks:invalid').status)
      .toBe(422);
  });
});

describe('Day 5 affiliate click contract', () => {
  const acknowledgement = getMockResponse('POST /api/clicks');
  const history = getMockResponse('GET /api/clicks');
  const click = history.body.items[0];

  it('represents new click acceptance as HTTP 201', () => {
    expect(acknowledgement.status).toBe(201);
    expect(acknowledgement.body.accepted).toBe(true);
  });

  it('matches the event identifier in click history', () => {
    expect(acknowledgement.body.eventId).toBe(click.eventId);
  });

  it('returns a paginated click history', () => {
    expect(history.status).toBe(200);
    expect(Array.isArray(history.body.items)).toBe(true);
    expect(history.body.nextCursor).toBeNull();
  });

  it('contains every required click entry field', () => {
    const fields = [
      'eventId', 'itemId', 'title', 'platform',
      'size', 'price', 'commissionRate',
      'estCommission', 'timestamp',
    ];

    for (const field of fields) {
      expect(click).toHaveProperty(field);
    }
  });

  it('references a known catalog product', () => {
    const catalog = getMockResponse('GET /api/catalog');
    expect(click.itemId).toBe(catalog.body.items[0].id);
  });

  it('matches trusted catalog financial values', () => {
    const catalog = getMockResponse('GET /api/catalog');
    const product = catalog.body.items[0];

    expect(click.price).toBe(product.price);
    expect(click.commissionRate).toBe(product.commissionRate);
  });

  it('matches the documented commission example', () => {
    const pricePaise = 89900;
    const rateTenths = 85;

    const commissionPaise = Math.floor(
      (pricePaise * rateTenths + 500) / 1000,
    );

    expect(click.estCommission).toBe(commissionPaise / 100);
    expect(click.estCommission).toBe(76.42);
  });

  it('provides a Unix millisecond timestamp', () => {
    expect(Number.isInteger(click.timestamp)).toBe(true);
    expect(click.timestamp).toBeGreaterThan(1_000_000_000_000);
  });

  it('represents duplicate clicks with the same acknowledgement', () => {
    const duplicate = getMockResponse('clicks:duplicate');

    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual(acknowledgement.body);
  });

  it('returns an empty click history', () => {
    const result = getMockResponse('clicks:empty');

    expect(result.status).toBe(200);
    expect(result.body.items).toEqual([]);
    expect(result.body.nextCursor).toBeNull();
  });

  it('does not include private body profile data', () => {
    const privateFields = [
      'heightCm', 'weightKg', 'customMeasurements',
      'customImage', 'skinToneId', 'shape',
    ];

    for (const field of privateFields) {
      expect(click).not.toHaveProperty(field);
    }
  });

  it('represents missing authentication as HTTP 401', () => {
    expect(getMockResponse('clicks:unauthenticated').status)
      .toBe(401);
  });

  it('represents unauthorized partner access as HTTP 403', () => {
    const result = getMockResponse('clicks:forbidden');

    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe('FORBIDDEN');
    expect(result.body).not.toHaveProperty('items');
  });

  it('represents unknown products as HTTP 404', () => {
    expect(getMockResponse('clicks:unknown-product').status)
      .toBe(404);
  });

  it('represents event identifier conflicts as HTTP 409', () => {
    expect(getMockResponse('clicks:conflict').status)
      .toBe(409);
  });

  it('represents rate limiting as HTTP 429', () => {
    expect(getMockResponse('clicks:rate-limited').status)
      .toBe(429);
  });
});

describe('Day 5 standardized error contract', () => {
  it('uses the same error envelope for every error fixture', () => {
    const responses = listMockExamples()
      .map(getMockResponse)
      .filter(response => response.status >= 400);

    for (const response of responses) {
      expect(Object.keys(response.body)).toEqual(['error']);

      expect(Object.keys(response.body.error).sort())
        .toEqual(['code', 'message', 'requestId']);
    }
  });

  it('provides stable machine-readable error codes', () => {
    for (const name of listMockExamples()) {
      const response = getMockResponse(name);

      if (response.status >= 400) {
        expect(response.body.error.code)
          .toMatch(/^[A-Z][A-Z0-9_]+$/);
      }
    }
  });

  it('provides non-empty error messages and request IDs', () => {
    for (const name of listMockExamples()) {
      const response = getMockResponse(name);

      if (response.status >= 400) {
        expect(typeof response.body.error.message).toBe('string');
        expect(response.body.error.message.length)
          .toBeGreaterThan(0);

        expect(typeof response.body.error.requestId).toBe('string');
        expect(response.body.error.requestId.length)
          .toBeGreaterThan(0);
      }
    }
  });

  it('provides unique example request identifiers', () => {
    const ids = listMockExamples()
      .map(getMockResponse)
      .filter(response => response.status >= 400)
      .map(response => response.body.error.requestId);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('represents internal server errors as HTTP 500', () => {
    const result = getMockResponse('api:internal-error');

    expect(result.status).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_ERROR');
  });

  it('represents service unavailability as HTTP 503', () => {
    const result = getMockResponse('api:unavailable');

    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('Day 5 fixture isolation', () => {
  it('returns independent response objects', () => {
    const first = getMockResponse('GET /api/catalog');
    const second = getMockResponse('GET /api/catalog');

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.body).not.toBe(second.body);
  });

  it('protects original catalog fixtures from mutation', () => {
    const response = getMockResponse('GET /api/catalog');

    response.body.items[0].price = 1;
    response.body.items[0].brand = 'Modified';

    const fresh = getMockResponse('GET /api/catalog');

    expect(fresh.body.items[0].price).toBe(899);
    expect(fresh.body.items[0].brand).toBe('Demo Brand');
  });

  it('protects nested saved look snapshots from mutation', () => {
    const response = getMockResponse('POST /api/looks');

    response.body.look.topItem.title = 'Modified';

    const fresh = getMockResponse('POST /api/looks');

    expect(fresh.body.look.topItem.title)
      .toBe('Block-Print Cotton Kurta');
  });

  it('protects error fixtures from mutation', () => {
    const response = getMockResponse('parse-url:unsupported');

    response.body.error.code = 'MODIFIED';

    expect(
      getMockResponse('parse-url:unsupported').body.error.code,
    ).toBe('UNSUPPORTED_RETAILER');
  });

  it('returns an independent fixture name list', () => {
    const names = listMockExamples();
    names.length = 0;

    expect(listMockExamples()).toHaveLength(29);
  });

  it('provides JSON-serializable responses', () => {
    for (const name of listMockExamples()) {
      const response = getMockResponse(name);

      expect(JSON.parse(JSON.stringify(response)))
        .toEqual(response);
    }
  });
});
