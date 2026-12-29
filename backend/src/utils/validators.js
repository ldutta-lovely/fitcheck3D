const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const VALID_GENDERS = ['female', 'male'];
export const VALID_FIT_PREFS = ['snug', 'regular', 'relaxed', 'oversized'];
export const VALID_OUTFIT_MODES = ['separates', 'dress'];
export const VALID_PLATFORMS = ['myntra', 'amazon', 'flipkart', 'meesho', 'ajio', 'other'];
export const VALID_SHAPES = {
  female: ['slim', 'balanced', 'pear', 'athletic', 'apple'],
  male: ['slim', 'balanced', 'athletic', 'broad', 'apple'],
};

export const PLATFORM_DEFAULT_RATES = {
  myntra: 8.5,
  amazon: 5.0,
  flipkart: 6.5,
  meesho: 11.0,
  ajio: 8.0,
  other: 8.0,
};

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Normalizes a single query parameter: returns null if omitted/empty, or error if repeated as an array.
 */
export function readQueryParam(raw, name = 'parameter') {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (Array.isArray(raw)) {
    return { ok: false, error: `${name} query parameter must not be repeated` };
  }
  const str = String(raw).trim();
  return str === '' ? { ok: true, value: null } : { ok: true, value: str };
}

function isPrivateOrLocalHostname(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h === '[::1]') return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/**
 * Validates external HTTP/HTTPS URLs while blocking relative URLs, credentials, and private/SSRF hosts.
 */
export function validateHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { ok: false, error: 'URL must be a string' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'URL must be between 1 and 2048 characters' };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: 'URL must start with http:// or https://' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'URL must not contain embedded credentials' };
    }
    if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) {
      return { ok: false, error: 'URL hostname is not allowed' };
    }
    if (!/\.[a-z]{2,}$/i.test(parsed.hostname)) {
      return { ok: false, error: 'URL must contain a valid public hostname' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Malformed URL' };
  }
}

const STANDARD_HTTP_PORTS = new Set(['', '80', '443']);

/**
 * Validates external HTTP/HTTPS URLs while enforcing standard HTTP/HTTPS ports (80/443).
 */
export function validateStandardHttpUrl(rawUrl) {
  const check = validateHttpUrl(rawUrl);
  if (!check.ok) return check;
  const parsed = new URL(check.url);
  if (!STANDARD_HTTP_PORTS.has(parsed.port)) {
    return { ok: false, error: 'URL port must be standard HTTP/HTTPS (80 or 443)' };
  }
  return check;
}

export function isShapeValidForGender(shape, gender) {
  const allowed = VALID_SHAPES[gender];
  return Array.isArray(allowed) ? allowed.includes(shape) : false;
}

export function validateRegisterInput(body) {
  if (!isPlainObject(body)) {
    return { ok: false, errors: ['Request body must be a JSON object'] };
  }
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    errors.push('name must be between 2 and 80 characters');
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    errors.push('email must be a valid email address');
  }
  if (password.length < 8 || password.length > 128) {
    errors.push('password must be between 8 and 128 characters');
  }

  return errors.length
    ? { ok: false, errors }
    : { ok: true, data: { name, email, password } };
}

export function validateLoginInput(body) {
  if (!isPlainObject(body)) {
    return { ok: false, errors: ['Request body must be a JSON object'] };
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || !password) {
    return { ok: false, errors: ['valid email and password are required'] };
  }
  return { ok: true, data: { email, password } };
}

export function validateCustomMeasurements(raw) {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'customMeasurements must be an object or null' };
  }
  const bounds = {
    chest: [66, 150],
    waist: [50, 145],
    hip: [72, 160],
  };
  const out = {};
  for (const [key, [min, max]] of Object.entries(bounds)) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const num = Number(raw[key]);
    if (!Number.isFinite(num) || num < min || num > max) {
      return { ok: false, error: `${key} measurement must be between ${min} and ${max} cm` };
    }
    out[key] = Math.round(num);
  }
  return { ok: true, value: Object.keys(out).length ? out : null };
}

export function validateProfileInput(body, { partial = false } = {}) {
  if (!isPlainObject(body)) {
    return { ok: false, errors: ['Request body must be a JSON object'] };
  }
  const errors = [];
  const data = {};

  if (!partial || body.label !== undefined) {
    const label = typeof body.label === 'string' ? body.label.trim() : 'Primary Profile';
    if (label.length < 1 || label.length > 80) errors.push('label must be 1–80 characters');
    else data.label = label;
  }

  const resolvedGender = body.gender;
  if (!partial || body.gender !== undefined) {
    if (!VALID_GENDERS.includes(body.gender)) errors.push('gender must be female or male');
    else data.gender = body.gender;
  }

  if (!partial || body.heightCm !== undefined) {
    const h = Number(body.heightCm);
    if (!Number.isInteger(h) || h < 122 || h > 198) {
      errors.push('heightCm must be an integer between 122 and 198');
    } else {
      data.heightCm = h;
    }
  }

  if (!partial || body.weightKg !== undefined) {
    const w = Number(body.weightKg);
    if (!Number.isFinite(w) || w < 35 || w > 150) {
      errors.push('weightKg must be between 35 and 150');
    } else {
      data.weightKg = Math.round(w * 10) / 10;
    }
  }

  if (!partial || body.shape !== undefined) {
    const shape = body.shape ?? 'balanced';
    const allowedShapes = resolvedGender && VALID_SHAPES[resolvedGender]
      ? VALID_SHAPES[resolvedGender]
      : [...new Set([...VALID_SHAPES.female, ...VALID_SHAPES.male])];
    if (!allowedShapes.includes(shape)) errors.push(`shape must be one of: ${allowedShapes.join(', ')}`);
    else data.shape = shape;
  }

  if (!partial || body.skinToneId !== undefined) {
    const skinToneId = typeof body.skinToneId === 'string' ? body.skinToneId.trim() : 'wheatish';
    if (!skinToneId || skinToneId.length > 32) errors.push('skinToneId must be 1–32 characters');
    else data.skinToneId = skinToneId;
  }

  if (!partial || body.fitPref !== undefined) {
    const fitPref = body.fitPref ?? 'regular';
    if (!VALID_FIT_PREFS.includes(fitPref)) {
      errors.push(`fitPref must be one of: ${VALID_FIT_PREFS.join(', ')}`);
    } else {
      data.fitPref = fitPref;
    }
  }

  if (!partial || body.customMeasurements !== undefined) {
    const cmCheck = validateCustomMeasurements(body.customMeasurements);
    if (!cmCheck.ok) errors.push(cmCheck.error);
    else data.customMeasurements = cmCheck.value;
  }

  if (body.isDefault !== undefined) {
    if (typeof body.isDefault !== 'boolean') {
      errors.push('isDefault must be a boolean');
    } else {
      data.isDefault = body.isDefault;
    }
  } else if (!partial) {
    data.isDefault = false;
  }

  return errors.length ? { ok: false, errors } : { ok: true, data };
}

function sanitizeSnapshotColor(rawColor) {
  if (typeof rawColor !== 'string') return '#4b6e8c';
  const trimmed = rawColor.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed) || /^[a-zA-Z0-9 _-]{1,24}$/.test(trimmed)) {
    return trimmed;
  }
  return '#4b6e8c';
}

function sanitizeGarmentSnapshot(raw) {
  if (raw === undefined || raw === null) return null;
  if (!isPlainObject(raw)) return null;
  return {
    id: typeof raw.id === 'string' ? raw.id.slice(0, 80) : null,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 160) : 'Outfit Item',
    brand: typeof raw.brand === 'string' ? raw.brand.slice(0, 80) : null,
    platform: VALID_PLATFORMS.includes(raw.platform) ? raw.platform : 'other',
    slot: ['top', 'bottom', 'dress'].includes(raw.slot) ? raw.slot : 'top',
    style: typeof raw.style === 'string' ? raw.style.slice(0, 40) : 'tshirt',
    color: sanitizeSnapshotColor(raw.color),
    pattern: typeof raw.pattern === 'string' ? raw.pattern.slice(0, 32) : 'cotton',
    price: Number.isFinite(Number(raw.price)) && Number(raw.price) >= 0 ? Math.round(Number(raw.price)) : 0,
    url: typeof raw.url === 'string' && validateStandardHttpUrl(raw.url).ok ? raw.url.trim() : null,
  };
}

export function validateLookInput(body, { partial = false } = {}) {
  if (!isPlainObject(body)) {
    return { ok: false, errors: ['Request body must be a JSON object'] };
  }
  const base = validateProfileInput(
    {
      ...body,
      label: body.label ?? 'Look',
    },
    { partial }
  );
  const errors = base.ok ? [] : [...base.errors];
  const data = base.ok ? { ...base.data } : {};
  delete data.label;
  delete data.isDefault;

  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 120) errors.push('name must be 1–120 characters');
    else data.name = name;
  }

  if (!partial || body.swatch !== undefined) {
    const swatch = typeof body.swatch === 'string' ? body.swatch.trim() : '#1a1917';
    if (!/^#[0-9a-f]{3,8}$/i.test(swatch)) errors.push('swatch must be a valid hex color');
    else data.swatch = swatch;
  }

  if (!partial || body.activeOutfitMode !== undefined) {
    const mode = body.activeOutfitMode ?? 'separates';
    if (!VALID_OUTFIT_MODES.includes(mode)) errors.push('activeOutfitMode must be separates or dress');
    else if (data.gender === 'male' && mode === 'dress') {
      errors.push('activeOutfitMode dress is only supported for female looks');
    } else {
      data.activeOutfitMode = mode;
    }
  }

  if (body.profileId !== undefined) {
    if (body.profileId !== null && !isUuid(body.profileId)) {
      errors.push('profileId must be a valid UUID or null');
    } else {
      data.profileId = body.profileId;
    }
  } else if (!partial) {
    data.profileId = null;
  }

  if (!partial || body.topItem !== undefined) data.topItem = sanitizeGarmentSnapshot(body.topItem);
  if (!partial || body.bottomItem !== undefined) data.bottomItem = sanitizeGarmentSnapshot(body.bottomItem);
  if (!partial || body.dressItem !== undefined) data.dressItem = sanitizeGarmentSnapshot(body.dressItem);

  return errors.length ? { ok: false, errors } : { ok: true, data };
}

export function validateClickInput(body) {
  if (!isPlainObject(body)) {
    return { ok: false, errors: ['Request body must be a JSON object'] };
  }
  const errors = [];
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const platform = typeof body.platform === 'string' ? body.platform.trim().toLowerCase() : 'other';
  const targetCheck = validateStandardHttpUrl(body.targetUrl);

  if (title.length < 1 || title.length > 200) {
    errors.push('title must be 1–200 characters');
  }
  if (!VALID_PLATFORMS.includes(platform)) {
    errors.push(`platform must be one of: ${VALID_PLATFORMS.join(', ')}`);
  }
  if (!targetCheck.ok) {
    errors.push(`targetUrl invalid: ${targetCheck.error}`);
  }

  const priceRaw = body.priceInr ?? body.price ?? 0;
  const priceInr = Number(priceRaw);
  if (!Number.isFinite(priceInr) || priceInr < 0 || priceInr > 10000000) {
    errors.push('priceInr must be a non-negative number');
  }

  const rateRaw = body.commissionRate ?? PLATFORM_DEFAULT_RATES[platform] ?? 8.0;
  const commissionRate = Number(rateRaw);
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
    errors.push('commissionRate must be between 0 and 100');
  }

  const catalogItemId = body.catalogItemId ?? null;
  if (catalogItemId !== null && !isUuid(catalogItemId)) {
    errors.push('catalogItemId must be a valid UUID when provided');
  }

  const recommendedSize =
    typeof body.recommendedSize === 'string' ? body.recommendedSize.trim().slice(0, 24) : null;
  const itemRef = typeof body.itemRef === 'string' ? body.itemRef.trim().slice(0, 120) : null;
  const referrer = typeof body.referrer === 'string' ? body.referrer.trim().slice(0, 512) : null;

  if (errors.length) return { ok: false, errors };

  const cleanPrice = Math.round(priceInr);
  const cleanRate = Math.round(commissionRate * 100) / 100;
  const estCommissionInr = Math.round(((cleanPrice * cleanRate) / 100) * 100) / 100;

  return {
    ok: true,
    data: {
      catalogItemId,
      itemRef,
      title,
      platform,
      priceInr: cleanPrice,
      commissionRate: cleanRate,
      estCommissionInr,
      recommendedSize: recommendedSize || null,
      targetUrl: targetCheck.url,
      referrer: referrer || null,
    },
  };
}
