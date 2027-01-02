import { DEFAULT_PARTNER_CONFIG, PLATFORMS } from '../types/schema';
import { isCatalogItemId } from './catalogId';

const CONFIG_KEY = 'fitcheck3d_partner_config_v1';
const CLICKS_KEY = 'fitcheck3d_affiliate_clicks_v1';
const SAVED_LOOKS_KEY = 'fitcheck3d_saved_looks_v1';
const BODY_PROFILE_KEY = 'fitcheck3d_body_profile_v1';

export function loadBodyProfile() {
  try {
    const raw = localStorage.getItem(BODY_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBodyProfile(profile) {
  try {
    localStorage.setItem(BODY_PROFILE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

function parseSafeHttpUrl(rawUrl) {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return null;

  try {
    const url = new URL(normalized);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    if (!/\.[a-z]{2,}$/i.test(url.hostname)) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

export function isValidProductUrl(rawUrl) {
  return parseSafeHttpUrl(rawUrl) !== null;
}

export function getItemPurchaseLink(item, partnerConfig) {
  if (/^https?:\/\//i.test(item.affiliateUrl) && isValidProductUrl(item.affiliateUrl)) {
    return item.affiliateMethod || item.affiliateUrl !== item.url
      ? { url: item.affiliateUrl, method: item.affiliateMethod || 'Affiliate link' }
      : { url: item.affiliateUrl, method: 'Retailer link', tracked: false };
  }
  if (isCatalogItemId(item.id)) {
    const url = parseSafeHttpUrl(item.url);
    return { url: url?.href ?? '#', method: 'Retailer link', tracked: false };
  }
  return buildAffiliateUrl(item.url, item.platform, partnerConfig);
}

export function loadPartnerConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? { ...DEFAULT_PARTNER_CONFIG, ...JSON.parse(raw) } : { ...DEFAULT_PARTNER_CONFIG };
  } catch {
    return { ...DEFAULT_PARTNER_CONFIG };
  }
}

export function savePartnerConfig(cfg) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function detectPlatform(urlStr) {
  const url = parseSafeHttpUrl(urlStr);
  if (!url) return 'other';

  const hostname = url.hostname.toLowerCase();

  const matchesDomain = (domain) =>
    hostname === domain ||
    hostname.endsWith(`.${domain}`);

  if (matchesDomain('myntra.com')) {
    return 'myntra';
  }

  if (
    matchesDomain('amazon.in') ||
    matchesDomain('amazon.com') ||
    matchesDomain('amzn.to')
  ) {
    return 'amazon';
  }

  if (
    matchesDomain('flipkart.com') ||
    matchesDomain('fkrt.it')
  ) {
    return 'flipkart';
  }

  if (matchesDomain('meesho.com')) {
    return 'meesho';
  }
  if (matchesDomain('ajio.com')) {
    return 'ajio';
  }

  return 'other';
}

export function normalizeUrl(urlStr) {
  if (typeof urlStr !== 'string') return '';

  const trimmed = urlStr.trim();

  if (!trimmed) return '';

  // Reject relative URLs and ambiguous separators.
  if (/^[/?#]/.test(trimmed) || trimmed.includes('\\')) {
    return '';
  }

  // Preserve explicitly supplied HTTP(S) URLs.
  if (/^https?:\/\/[^/]/i.test(trimmed)) {
    return trimmed;
  }

  // Reject unsupported or malformed URL schemes.
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return '';
  }

  // Support ordinary domain-only product links.
  return `https://${trimmed}`;
}

/**
 * Generates an affiliate-monetized deep link from any product URL.
 * Mirrors the exact URL rewriting used by Amazon Associates, Cuelinks, Admitad, and EarnKaro.
 */
export function buildAffiliateUrl(rawUrl, platformId, config = DEFAULT_PARTNER_CONFIG) {
  const cleanUrl = normalizeUrl(rawUrl);
  if (!isValidProductUrl(cleanUrl)) {
    return {
      url: '#',
      method: 'Invalid URL',
      appReady: false,
    };
  }

  const detectedPlatform = detectPlatform(cleanUrl);

  // Do not trust an explicitly supplied platform
  // when it conflicts with the actual hostname.
  const pid = platformId === 'other'
    ? 'other'
    : detectedPlatform;
  const encoded = encodeURIComponent(cleanUrl);

  if (pid === 'amazon') {
    try {
      const u = new URL(cleanUrl);
      u.searchParams.set('tag', (config.amazonTag || 'fitcheck3d-21').trim());
      u.searchParams.set('linkCode', 'll1');
      if (config.preferAppDeepLink) {
        u.searchParams.set('ref_', 'as_li_ss_tl');
      }
      return {
        url: u.toString(),
        method: `Amazon Associates (?tag=${config.amazonTag || 'fitcheck3d-21'})`,
        appReady: Boolean(config.preferAppDeepLink),
      };
    } catch {
      return { url: cleanUrl, method: 'Amazon Associates', appReady: false };
    }
  }

  if (pid === 'myntra' || pid === 'ajio') {
    const cuelinksPid = (config.cuelinksPid || 'FITCHECK_PID').trim();
    return {
      url: `https://linksredirect.com/?pid=${encodeURIComponent(cuelinksPid)}&url=${encoded}`,
      method: `Cuelinks Smart Deep-Link (pid=${cuelinksPid})`,
      appReady: Boolean(config.preferAppDeepLink),
    };
  }

  if (pid === 'flipkart') {
    const admitad = (config.admitadCode || 'fitcheck3d').trim();
    return {
      url: `https://ad.admitad.com/g/${encodeURIComponent(admitad)}/?ulp=${encoded}`,
      method: `Admitad Deep-Link (${admitad})`,
      appReady: Boolean(config.preferAppDeepLink),
    };
  }

  if (pid === 'meesho') {
    const creator = (config.meeshoCreatorId || 'fitcheck3d').trim();
    try {
      const u = new URL(cleanUrl);
      u.searchParams.set('utm_source', 'fitcheck3d');
      u.searchParams.set('utm_medium', 'creator_affiliate');
      u.searchParams.set('creator', creator);
      return {
        url: u.toString(),
        method: `Meesho Creator / EarnKaro (${creator})`,
        appReady: Boolean(config.preferAppDeepLink),
      };
    } catch {
      return { url: cleanUrl, method: 'Meesho Creator', appReady: false };
    }
  }

  const tpl = (config.customTemplate || '{url}?utm_source=fitcheck3d&ref=affiliate').trim();
  // Safely merge query parameters when template appends "?..." to a URL that may already have a query string
  const qMatch = tpl.match(/^\{url\}\?(.+)$/i);
  if (qMatch) {
    try {
      const u = new URL(cleanUrl);
      const extra = new URLSearchParams(qMatch[1]);
      extra.forEach((value, key) => {
        u.searchParams.set(key, value);
      });
      return {
        url: u.toString(),
        method: 'Custom Affiliate Template',
        appReady: false,
      };
    } catch {
      // fall through to template replacement
    }
  }
  const safeTpl = /^https?:\/\//i.test(tpl) || tpl.startsWith('{url}') ? tpl : '{url}';
  const generatedUrl = safeTpl.replace('{url}', cleanUrl);

  if (!isValidProductUrl(generatedUrl)) {
    return {
      url: '#',
      method: 'Invalid URL',
      appReady: false,
    };
  }

  return {
    url: generatedUrl,
    method: 'Custom Affiliate Template',
    appReady: false,
  };
}

/**
 * Extracts a human-readable title, garment slot, and style from an e-commerce URL slug.
 */
export function parseProductUrl(rawUrl, fallbackGender = 'female') {
  const cleanUrl = normalizeUrl(rawUrl);
  const platform = detectPlatform(cleanUrl);
  const pInfo = PLATFORMS[platform] || PLATFORMS.other;

  let text = '';
  try {
    const u = new URL(cleanUrl);
    text = decodeURIComponent(u.pathname + ' ' + u.search).toLowerCase();
  } catch {
    text = cleanUrl.toLowerCase();
  }

  // Try to extract readable title from URL segments
  let title = '';
  try {
    const u = new URL(cleanUrl);
    const parts = u.pathname
      .split('/')
      .filter((seg) => seg && seg.length > 3 && !/^\d+$/.test(seg) && !['dp', 'gp', 'product', 'buy', 'p', 's'].includes(seg.toLowerCase()));
    const best = parts.sort((a, b) => b.length - a.length)[0] || '';
    if (best) {
      title = best
        .replace(/[-_+]+/g, ' ')
        .replace(/\b(itm|pid|b0[a-z0-9]{8})\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 7)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
  } catch {
    title = '';
  }
  if (!title || title.length < 3) {
    title = `${pInfo.name} Imported Outfit`;
  }

  const hasWord = (pattern) => new RegExp(`(?:^|[^a-z])(?:${pattern})(?:$|[^a-z])`, 'i').test(text);

  // Infer gender
  let gender = fallbackGender;
  if (hasWord('women|woman|female|ladies|girl|kurti|saree|anarkali|palazzo|skirt|dress|crop')) {
    gender = 'female';
  } else if (hasWord('men|man|male|boys|mens')) {
    gender = 'male';
  }

  // Infer slot & garment style
  let slot = 'top';
  let style = 'tshirt';
  let pattern = 'cotton';
  let color = '#4b6e8c';

  if (hasWord('anarkali|gown|maxi')) {
    slot = 'dress';
    style = 'anarkali';
    pattern = 'blockprint';
    color = '#8f3d2e';
    gender = 'female';
  } else if (hasWord('tube|strapless|bandeau') && hasWord('dress|frock|mini|bodycon')) {
    slot = 'dress';
    style = 'tube_dress';
    pattern = 'cotton';
    color = '#23262c';
    gender = 'female';
  } else if (hasWord('mini|short') && hasWord('dress|frock')) {
    slot = 'dress';
    style = 'mini_dress';
    pattern = 'cotton';
    color = '#d4a3a0';
    gender = 'female';
  } else if (hasWord('dress|frock|midi')) {
    slot = 'dress';
    style = 'midi_dress';
    pattern = 'floral';
    color = '#d4a3a0';
    gender = 'female';
  } else if (hasWord('palazzo|wide[-\\s]?leg|culotte')) {
    slot = 'bottom';
    style = 'palazzo';
    pattern = 'linen';
    color = '#f4f1ea';
    gender = 'female';
  } else if (hasWord('skirt|skirts')) {
    slot = 'bottom';
    style = 'skirt';
    pattern = 'floral';
    color = '#6f4a68';
    gender = 'female';
  } else if (hasWord('jean|jeans|denim')) {
    slot = 'bottom';
    style = 'jeans';
    pattern = 'denim';
    color = '#4b6e8c';
  } else if (hasWord('trouser|trousers|chino|chinos|pant|pants|formal')) {
    slot = 'bottom';
    style = 'trousers';
    pattern = 'linen';
    color = '#c8a97e';
  } else if (hasWord('jogger|joggers|track|trackpant|trackpants')) {
    slot = 'bottom';
    style = 'joggers';
    pattern = 'cotton';
    color = '#3e4249';
  } else if (hasWord('short|shorts')) {
    slot = 'bottom';
    style = 'shorts';
    pattern = 'cotton';
    color = '#4f6b58';
  } else if (hasWord('kurta|kurtas|kurti|kurtis|tunic')) {
    slot = 'top';
    style = 'kurta';
    pattern = 'blockprint';
    color = '#b8862b';
  } else if (hasWord('hoodie|hoodies|sweatshirt|sweatshirts')) {
    slot = 'top';
    style = 'hoodie';
    pattern = 'cotton';
    color = '#4f6b58';
  } else if (hasWord('blazer|blazers|jacket|jackets|coat')) {
    slot = 'top';
    style = 'blazer';
    pattern = 'linen';
    color = '#1e3a5f';
  } else if (hasWord('crop|croptop')) {
    slot = 'top';
    style = 'croptop';
    pattern = 'cotton';
    color = '#8f3d2e';
    gender = 'female';
  } else if (hasWord('shirt|shirts|oxford') && !hasWord('t[-\\s]?shirt|t[-\\s]?shirts|tee|tees')) {
    slot = 'top';
    style = 'shirt';
    pattern = hasWord('check|checked|checks|plaid') ? 'checks' : hasWord('stripe|striped|stripes') ? 'stripes' : 'linen';
    color = '#f4f1ea';
  } else if (hasWord('oversize|oversized|baggy|drop[-\\s]?shoulder')) {
    slot = 'top';
    style = 'oversized_tee';
    pattern = 'graphic';
    color = '#23262c';
  }

  // Color hints from URL (whole-word matched so "flared"/"tiered"/"tailored" never match "red")
  if (hasWord('black|jet|charcoal')) color = '#23262c';
  else if (hasWord('white|ivory|off[-\\s]?white|offwhite')) color = '#f4f1ea';
  else if (hasWord('navy|midnight')) color = '#1e3a5f';
  else if (hasWord('olive|green|sage|emerald|mint')) color = '#4f6b58';
  else if (hasWord('red|maroon|rust|terracotta|burgundy|crimson')) color = '#8f3d2e';
  else if (hasWord('pink|rose|blush|magenta|coral')) color = '#d4a3a0';
  else if (hasWord('yellow|mustard|gold|marigold')) color = '#b8862b';
  else if (hasWord('beige|khaki|cream|sand|tan|brown')) color = '#c8a97e';
  else if (hasWord('blue|indigo|aqua|teal|sky')) color = '#4b6e8c';
  else if (hasWord('purple|lavender|wine|plum|violet|lilac')) color = '#6f4a68';
  else if (hasWord('grey|gray|slate|silver')) color = '#6b7280';

  // Pattern overrides from URL (whole-word; "solid"/"plain" always wins over style default)
  if (hasWord('solid|plain')) pattern = 'cotton';
  else if (hasWord('stripe|striped|stripes')) pattern = 'stripes';
  else if (hasWord('check|checked|checks|plaid')) pattern = 'checks';
  else if (hasWord('floral|flower|botanical')) pattern = 'floral';
  else if (hasWord('block|ethnic|printed|print|bandhani|jaipuri')) pattern = 'blockprint';
  else if (hasWord('linen')) pattern = 'linen';

  const commissionRate = pInfo.defaultRate;

  return {
    id: `custom-${Date.now()}`,
    title,
    brand: pInfo.name,
    platform,
    gender,
    slot,
    style,
    color,
    pattern,
    price: platform === 'meesho' ? 499 : platform === 'flipkart' ? 799 : 1199,
    commissionRate,
    url: cleanUrl,
    isCustom: true,
  };
}

export function loadClickLog() {
  try {
    const raw = localStorage.getItem(CLICKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    { id: 'seed-1', title: 'Oversized Heavyweight Tee', platform: 'myntra', price: 899, commissionRate: 8.5, estCommission: 76, size: 'L', timestamp: Date.now() - 86400000 * 2 },
    { id: 'seed-2', title: 'Indigo Block-Print Straight Kurta', platform: 'meesho', price: 549, commissionRate: 11.0, estCommission: 60, size: 'XL', timestamp: Date.now() - 86400000 },
  ];
}

export function recordAffiliateClick(item, size) {
  const defaultRate = PLATFORMS[item.platform]?.defaultRate ?? PLATFORMS.other.defaultRate;
  const rate = item.commissionRate ?? defaultRate;
  const price = Number.isFinite(item.price) ? item.price : null;
  const estCommission = price === null ? null : Math.round((price * rate) / 100);
  const entry = {
    id: `clk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: item.title,
    platform: item.platform || 'other',
    price,
    commissionRate: rate,
    estCommission,
    size: size ?? null,
    timestamp: Date.now(),
  };
  const next = [entry, ...loadClickLog()].slice(0, 60);
  try {
    localStorage.setItem(CLICKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearClickLog() {
  try {
    localStorage.removeItem(CLICKS_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function loadSavedLooks() {
  try {
    const raw = localStorage.getItem(SAVED_LOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLook(look) {
  const current = loadSavedLooks();
  const next = [look, ...current].slice(0, 16);
  try {
    localStorage.setItem(SAVED_LOOKS_KEY, JSON.stringify(next));
    return { looks: next, saved: true, error: null };
  } catch (err) {
    return {
      looks: current,
      saved: false,
      error: err?.name === 'QuotaExceededError' ? 'quota' : 'storage',
    };
  }
}

export function deleteLook(id) {
  const next = loadSavedLooks().filter((l) => l.id !== id);
  try {
    localStorage.setItem(SAVED_LOOKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
