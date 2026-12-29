import { resolveEffectiveMeeshoId, rewriteAffiliateUrl } from './affiliateRewriter.js';
import { PLATFORM_DEFAULT_RATES, validateStandardHttpUrl } from '../utils/validators.js';

const NETWORK_SPECS = [
  {
    id: 'amazon',
    name: 'Amazon Associates India',
    envVar: 'AMAZON_TAG',
    placeholder: 'fitcheck3d-21',
    pattern: /^[a-z0-9][a-z0-9-]{1,40}-[0-9]{2}$/i,
    coveredPlatforms: ['amazon'],
    sampleUrl: 'https://www.amazon.in/dp/B09EXAMPLE',
  },
  {
    id: 'cuelinks',
    name: 'Cuelinks (Myntra & Ajio)',
    envVar: 'CUELINKS_PID',
    placeholder: 'FITCHECK_PID',
    pattern: /^[A-Za-z0-9_-]{4,40}$/,
    coveredPlatforms: ['myntra', 'ajio'],
    sampleUrl: 'https://www.myntra.com/kurtas/anouk/123456/buy',
  },
  {
    id: 'admitad',
    name: 'Admitad India (Flipkart)',
    envVar: 'ADMITAD_CODE',
    placeholder: 'fitcheck3d',
    pattern: /^[A-Za-z0-9_-]{4,48}$/,
    coveredPlatforms: ['flipkart'],
    sampleUrl: 'https://www.flipkart.com/mens-shirt/p/itmexample',
  },
  {
    id: 'meesho',
    name: 'Meesho Creator / EarnKaro',
    envVar: 'MEESHO_CREATOR_ID',
    placeholder: 'fitcheck3d',
    pattern: /^[A-Za-z0-9_-]{3,48}$/,
    coveredPlatforms: ['meesho'],
    sampleUrl: 'https://www.meesho.com/cotton-kurti/p/example1',
  },
];

export function maskPublisherId(rawId) {
  const s = String(rawId || '').trim();
  if (!s) return null;
  if (s.length <= 6) return '*'.repeat(s.length);
  return `${s.slice(0, 2)}${'*'.repeat(Math.min(8, s.length - 4))}${s.slice(-2)}`;
}

function getConfiguredId(specId, env) {
  if (specId === 'amazon') return env.amazonTag;
  if (specId === 'cuelinks') return env.cuelinksPid;
  if (specId === 'admitad') return env.admitadCode;
  if (specId === 'meesho') return env.meeshoCreatorId;
  return '';
}

function evaluateRewrittenAttribution(platform, affiliateUrl, expectedId) {
  let parsed;
  try {
    parsed = new URL(affiliateUrl);
  } catch {
    return { valid: false, checks: ['Affiliate URL could not be parsed'] };
  }

  const checks = [];
  if (platform === 'amazon') {
    const tagMatch = parsed.searchParams.get('tag') === expectedId;
    checks.push(tagMatch ? 'tag parameter verified' : 'Missing or mismatched Amazon tag');
    return { valid: tagMatch, checks };
  }
  if (platform === 'myntra' || platform === 'ajio') {
    const hostOk = parsed.hostname === 'linksredirect.com';
    const pidOk = parsed.searchParams.get('pid') === expectedId;
    const ulpOk = Boolean(parsed.searchParams.get('url'));
    checks.push(`linksredirect.com host=${hostOk}`, `pid verified=${pidOk}`, `target url preserved=${ulpOk}`);
    return { valid: hostOk && pidOk && ulpOk, checks };
  }
  if (platform === 'flipkart') {
    const hostOk = parsed.hostname === 'ad.admitad.com';
    const pathOk = parsed.pathname.includes(`/g/${encodeURIComponent(expectedId)}/`);
    const ulpOk = Boolean(parsed.searchParams.get('ulp'));
    checks.push(`ad.admitad.com host=${hostOk}`, `admitad code path=${pathOk}`, `ulp preserved=${ulpOk}`);
    return { valid: hostOk && pathOk && ulpOk, checks };
  }
  if (platform === 'meesho') {
    const creatorOk = parsed.searchParams.get('creator') === expectedId;
    const srcOk = parsed.searchParams.get('utm_source') === 'fitcheck3d';
    checks.push(`creator verified=${creatorOk}`, `utm_source verified=${srcOk}`);
    return { valid: creatorOk && srcOk, checks };
  }
  const refOk = parsed.searchParams.get('utm_source') === 'fitcheck3d';
  checks.push(`generic utm_source=${refOk}`);
  return { valid: refOk, checks };
}

/**
 * Audits publisher ID configuration, placeholder status, and deep-link formatting across networks.
 */
export function auditAffiliateNetworks(env) {
  let activeCount = 0;
  let placeholderCount = 0;
  let invalidCount = 0;

  const networks = NETWORK_SPECS.map((spec) => {
    const rawId = getConfiguredId(spec.id, env);
    const trimmed = String(rawId || '').trim();
    const earnkaroTrimmed = spec.id === 'meesho' ? String(env.earnkaroId || '').trim() : '';
    const earnkaroValid = Boolean(earnkaroTrimmed) && spec.pattern.test(earnkaroTrimmed);

    const primaryPlaceholder = !trimmed || trimmed === spec.placeholder;
    const primaryValid = Boolean(trimmed) && spec.pattern.test(trimmed);

    const isPlaceholder =
      spec.id === 'meesho' ? primaryPlaceholder && !earnkaroValid : primaryPlaceholder;
    const validFormat =
      spec.id === 'meesho'
        ? primaryValid && (!earnkaroTrimmed || earnkaroValid)
        : primaryValid;

    const status = !validFormat ? 'invalid' : isPlaceholder ? 'placeholder' : 'ready';
    if (status === 'ready') activeCount += 1;
    else if (status === 'placeholder') placeholderCount += 1;
    else invalidCount += 1;

    const sampleRewrite = rewriteAffiliateUrl(spec.sampleUrl, {
      amazonTag: env.amazonTag,
      cuelinksPid: env.cuelinksPid,
      admitadCode: env.admitadCode,
      meeshoCreatorId: env.meeshoCreatorId,
      earnkaroId: env.earnkaroId,
    });
    const effectiveExpectedId =
      spec.id === 'meesho'
        ? resolveEffectiveMeeshoId({ meeshoCreatorId: env.meeshoCreatorId, earnkaroId: env.earnkaroId })
        : trimmed;
    const verification = sampleRewrite.ok
      ? evaluateRewrittenAttribution(sampleRewrite.platform, sampleRewrite.affiliateUrl, effectiveExpectedId)
      : { valid: false, checks: [sampleRewrite.error || 'Rewrite failed'] };

    return {
      id: spec.id,
      name: spec.name,
      envVar: spec.envVar,
      status,
      isPlaceholder,
      validFormat,
      maskedId: maskPublisherId(trimmed),
      ...(spec.id === 'meesho'
        ? earnkaroTrimmed
          ? { earnkaroConfigured: earnkaroValid, earnkaroMaskedId: maskPublisherId(earnkaroTrimmed) }
          : { earnkaroConfigured: false }
        : {}),
      coveredPlatforms: spec.coveredPlatforms,
      commissionRates: Object.fromEntries(
        spec.coveredPlatforms.map((p) => [p, PLATFORM_DEFAULT_RATES[p] ?? 8.0])
      ),
      attributionVerified: verification.valid,
      checks: verification.checks,
    };
  });

  return {
    allNetworksProductionReady: activeCount === NETWORK_SPECS.length && invalidCount === 0,
    totalNetworks: NETWORK_SPECS.length,
    activeCount,
    placeholderCount,
    invalidCount,
    networks,
    complianceChecklist: {
      privacyPolicyPath: '/legal/privacy',
      termsPath: '/legal/terms',
      affiliateDisclosurePath: '/legal/affiliate-disclosure',
      contactEmail: env.legalContactEmail,
    },
  };
}

/**
 * Validates and dry-runs affiliate deep-link rewriting & tracking parameter integrity.
 */
export function verifyAffiliateDeepLink({ url, platform, preferAppDeepLink = true, env }) {
  const urlCheck = validateStandardHttpUrl(url);
  if (!urlCheck.ok) {
    return { ok: false, error: urlCheck.error };
  }
  const rewritten = rewriteAffiliateUrl(urlCheck.url, {
    platform,
    preferAppDeepLink,
    amazonTag: env.amazonTag,
    cuelinksPid: env.cuelinksPid,
    admitadCode: env.admitadCode,
    meeshoCreatorId: env.meeshoCreatorId,
    earnkaroId: env.earnkaroId,
  });
  if (!rewritten.ok) {
    return { ok: false, error: rewritten.error };
  }

  const expectedId =
    rewritten.platform === 'amazon'
      ? env.amazonTag
      : rewritten.platform === 'myntra' || rewritten.platform === 'ajio'
      ? env.cuelinksPid
      : rewritten.platform === 'flipkart'
      ? env.admitadCode
      : resolveEffectiveMeeshoId({ meeshoCreatorId: env.meeshoCreatorId, earnkaroId: env.earnkaroId });

  const attribution = evaluateRewrittenAttribution(rewritten.platform, rewritten.affiliateUrl, expectedId);
  return {
    ok: true,
    originalUrl: urlCheck.url,
    platform: rewritten.platform,
    affiliateUrl: rewritten.affiliateUrl,
    method: rewritten.method,
    commissionRate: rewritten.commissionRate,
    appReady: rewritten.appReady,
    verified: attribution.valid,
    trackingChecks: attribution.checks,
  };
}
