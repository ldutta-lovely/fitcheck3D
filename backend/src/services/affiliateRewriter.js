import { PLATFORM_DEFAULT_RATES, validateStandardHttpUrl } from '../utils/validators.js';

function hostnameMatches(hostname, domain) {
  const h = hostname.toLowerCase();
  return h === domain || h.endsWith(`.${domain}`);
}

export function resolveEffectiveMeeshoId(options = {}) {
  const primary = String(options.meeshoCreatorId || process.env.MEESHO_CREATOR_ID || '').trim();
  const earnkaro = String(options.earnkaroId || process.env.EARNKARO_ID || '').trim();
  if (primary && primary !== 'fitcheck3d') return primary;
  if (earnkaro) return earnkaro;
  return primary || 'fitcheck3d';
}

/**
 * Hostname-based platform detection (FC-SEC-004: prevents substring spoofing via paths or subdomains).
 */
export function detectPlatformFromUrl(rawUrl) {
  const check = validateStandardHttpUrl(rawUrl);
  if (!check.ok) return 'other';
  const host = new URL(check.url).hostname.toLowerCase();
  if (hostnameMatches(host, 'myntra.com')) return 'myntra';
  if (hostnameMatches(host, 'amazon.in') || hostnameMatches(host, 'amzn.to') || hostnameMatches(host, 'amazon.com')) {
    return 'amazon';
  }
  if (hostnameMatches(host, 'flipkart.com') || hostnameMatches(host, 'fkrt.it')) return 'flipkart';
  if (hostnameMatches(host, 'meesho.com')) return 'meesho';
  if (hostnameMatches(host, 'ajio.com')) return 'ajio';
  return 'other';
}

/**
 * Server-side affiliate deep-link rewriter (Day 9).
 */
export function rewriteAffiliateUrl(rawUrl, options = {}) {
  const check = validateStandardHttpUrl(rawUrl);
  if (!check.ok) {
    return {
      ok: false,
      error: check.error,
    };
  }

  const cleanUrl = check.url;
  const platform = options.platform || detectPlatformFromUrl(cleanUrl);
  const encoded = encodeURIComponent(cleanUrl);
  const preferAppDeepLink = options.preferAppDeepLink !== false;

  const amazonTag = (options.amazonTag || process.env.AMAZON_TAG || 'fitcheck3d-21').trim();
  const cuelinksPid = (options.cuelinksPid || process.env.CUELINKS_PID || 'FITCHECK_PID').trim();
  const admitadCode = (options.admitadCode || process.env.ADMITAD_CODE || 'fitcheck3d').trim();
  const meeshoCreatorId = resolveEffectiveMeeshoId(options);

  if (platform === 'amazon') {
    const u = new URL(cleanUrl);
    u.searchParams.set('tag', amazonTag);
    u.searchParams.set('linkCode', 'll1');
    if (preferAppDeepLink) {
      u.searchParams.set('ref_', 'as_li_ss_tl');
    }
    return {
      ok: true,
      platform,
      affiliateUrl: u.toString(),
      method: `Amazon Associates (?tag=${amazonTag})`,
      commissionRate: PLATFORM_DEFAULT_RATES.amazon,
      appReady: preferAppDeepLink,
    };
  }

  if (platform === 'myntra' || platform === 'ajio') {
    return {
      ok: true,
      platform,
      affiliateUrl: `https://linksredirect.com/?pid=${encodeURIComponent(cuelinksPid)}&url=${encoded}`,
      method: `Cuelinks Smart Deep-Link (pid=${cuelinksPid})`,
      commissionRate: PLATFORM_DEFAULT_RATES[platform] ?? 8.5,
      appReady: preferAppDeepLink,
    };
  }

  if (platform === 'flipkart') {
    return {
      ok: true,
      platform,
      affiliateUrl: `https://ad.admitad.com/g/${encodeURIComponent(admitadCode)}/?ulp=${encoded}`,
      method: `Admitad Deep-Link (${admitadCode})`,
      commissionRate: PLATFORM_DEFAULT_RATES.flipkart,
      appReady: preferAppDeepLink,
    };
  }

  if (platform === 'meesho') {
    const u = new URL(cleanUrl);
    u.searchParams.set('utm_source', 'fitcheck3d');
    u.searchParams.set('utm_medium', 'creator_affiliate');
    u.searchParams.set('creator', meeshoCreatorId);
    return {
      ok: true,
      platform,
      affiliateUrl: u.toString(),
      method: `Meesho Creator / EarnKaro (${meeshoCreatorId})`,
      commissionRate: PLATFORM_DEFAULT_RATES.meesho,
      appReady: preferAppDeepLink,
    };
  }

  const u = new URL(cleanUrl);
  u.searchParams.set('utm_source', 'fitcheck3d');
  u.searchParams.set('ref', 'affiliate');
  return {
    ok: true,
    platform: 'other',
    affiliateUrl: u.toString(),
    method: 'Generic Partner Tracking',
    commissionRate: PLATFORM_DEFAULT_RATES.other,
    appReady: false,
  };
}
