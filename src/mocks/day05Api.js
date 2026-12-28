/**
 * FitCheck 3D — Day 5 offline API fixtures.
 *
 * Contract version: 0.1.0 (DRAFT)
 * Synthetic demonstration data only.
 *
 * These fixtures do not perform network requests
 * or implement backend security controls.
 */

const product = {
  id: 'demo-kurta-001',
  title: 'Block-Print Cotton Kurta',
  brand: 'Demo Brand',
  platform: 'myntra',
  gender: 'female',
  slot: 'top',
  style: 'kurta',
  color: '#8f3d2e',
  pattern: 'blockprint',
  price: 899,
  currency: 'INR',
  commissionRate: 8.5,
  url: 'https://www.myntra.com/kurtas/demo-kurta',
  thumbnailUrl: null,
};

const catalogItem = {
  ...product,
  fabric: 'Cotton',
  mrp: 1799,
  rating: 4.4,
};

const parsedItem = {
  ...product,
  id: 'parsed-demo-001',
  title: 'Imported Cotton Kurta',
  brand: null,
  price: null,
  commissionRate: null,
  isCustom: true,
};

const look = {
  id: 'look-demo-001',
  clientId: 'e39da131-51f0-4a8e-ad63-cfc66e530f34',
  name: 'Demo kurta outfit',
  swatch: product.color,
  gender: 'female',
  heightCm: 165,
  weightKg: 60,
  shape: 'balanced',
  skinToneId: 'wheatish',
  fitPref: 'regular',
  customMeasurements: null,
  activeOutfitMode: 'separates',
  topItem: catalogItem,
  bottomItem: null,
  dressItem: null,
  createdAt: 1760000000000,
};

const click = {
  eventId: 'dbf55fd0-7d18-4011-bb7c-189ca82f46db',
  itemId: product.id,
  title: product.title,
  platform: product.platform,
  size: 'M',
  price: product.price,
  commissionRate: product.commissionRate,
  estCommission: 76.42,
  timestamp: 1760000001000,
};

const clickAcknowledgement = {
  eventId: click.eventId,
  accepted: true,
};

function errorResponse(status, code, message, requestId) {
  return {
    status,
    body: {
      error: {
        code,
        message,
        requestId,
      },
    },
  };
}

const examples = {
  'GET /api/catalog': {
    status: 200,
    body: {
      items: [catalogItem],
      nextCursor: null,
    },
  },

  'catalog:empty': {
    status: 200,
    body: {
      items: [],
      nextCursor: null,
    },
  },

  'POST /api/parse-url': {
    status: 200,
    body: {
      item: parsedItem,
    },
  },

  'GET /api/looks': {
    status: 200,
    body: {
      items: [look],
      nextCursor: null,
    },
  },

  'looks:empty': {
    status: 200,
    body: {
      items: [],
      nextCursor: null,
    },
  },

  'POST /api/looks': {
    status: 201,
    body: {
      look,
    },
  },

  'looks:duplicate': {
    status: 200,
    body: {
      look,
    },
  },

  'DELETE /api/looks/look-demo-001': {
    status: 204,
    body: null,
  },

  'POST /api/clicks': {
    status: 201,
    body: clickAcknowledgement,
  },

  'clicks:duplicate': {
    status: 200,
    body: clickAcknowledgement,
  },

  'GET /api/clicks': {
    status: 200,
    body: {
      items: [click],
      nextCursor: null,
    },
  },

  'clicks:empty': {
    status: 200,
    body: {
      items: [],
      nextCursor: null,
    },
  },

  'catalog:invalid-limit': errorResponse(
    400,
    'INVALID_PAGINATION',
    'Choose a limit between 1 and 50.',
    'req-demo-002',
  ),

  'parse-url:unsupported': errorResponse(
    422,
    'UNSUPPORTED_RETAILER',
    'Choose a product URL from a supported retailer.',
    'req-demo-001',
  ),

  'parse-url:invalid': errorResponse(
    422,
    'VALIDATION_ERROR',
    'Enter a valid product URL.',
    'req-demo-003',
  ),

  'parse-url:rate-limited': errorResponse(
    429,
    'RATE_LIMITED',
    'Too many requests. Try again later.',
    'req-demo-004',
  ),

  'parse-url:upstream-failure': errorResponse(
    502,
    'RETAILER_UNAVAILABLE',
    'The retailer is temporarily unavailable.',
    'req-demo-005',
  ),

  'parse-url:timeout': errorResponse(
    504,
    'RETAILER_TIMEOUT',
    'The retailer did not respond in time.',
    'req-demo-006',
  ),

  'looks:unauthenticated': errorResponse(
    401,
    'AUTH_REQUIRED',
    'Sign in to access your saved looks.',
    'req-demo-007',
  ),

  'looks:not-found': errorResponse(
    404,
    'LOOK_NOT_FOUND',
    'The requested look is unavailable.',
    'req-demo-008',
  ),

  'looks:conflict': errorResponse(
    409,
    'IDEMPOTENCY_CONFLICT',
    'The save identifier has already been used.',
    'req-demo-009',
  ),

  'looks:invalid': errorResponse(
    422,
    'VALIDATION_ERROR',
    'Check the supplied outfit information.',
    'req-demo-010',
  ),

  'clicks:unauthenticated': errorResponse(
    401,
    'AUTH_REQUIRED',
    'Sign in to access click history.',
    'req-demo-011',
  ),

  'clicks:forbidden': errorResponse(
    403,
    'FORBIDDEN',
    'You do not have access to partner records.',
    'req-demo-012',
  ),

  'clicks:unknown-product': errorResponse(
    404,
    'PRODUCT_NOT_FOUND',
    'The selected product is unavailable.',
    'req-demo-013',
  ),

  'clicks:conflict': errorResponse(
    409,
    'IDEMPOTENCY_CONFLICT',
    'The event identifier has already been used.',
    'req-demo-014',
  ),

  'clicks:rate-limited': errorResponse(
    429,
    'RATE_LIMITED',
    'Too many requests. Try again later.',
    'req-demo-015',
  ),

  'api:internal-error': errorResponse(
    500,
    'INTERNAL_ERROR',
    'Something went wrong. Try again later.',
    'req-demo-016',
  ),

  'api:unavailable': errorResponse(
    503,
    'SERVICE_UNAVAILABLE',
    'The service is temporarily unavailable.',
    'req-demo-017',
  ),
};

/**
 * Return an independent copy of a named fixture.
 *
 * Mutating a returned response must not change
 * the original fixture or subsequent responses.
 */
export function getMockResponse(example) {
  if (!Object.hasOwn(examples, example)) {
    throw new Error(`Unknown Day 5 fixture: ${example}`);
  }

  return structuredClone(examples[example]);
}

/**
 * Return the names of all available fixtures.
 */
export function listMockExamples() {
  return Object.keys(examples);
}
