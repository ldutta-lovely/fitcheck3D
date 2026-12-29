import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../config/env.js';
import { validateStandardHttpUrl } from '../utils/validators.js';
import { auditAffiliateNetworks } from './affiliateNetworkAudit.js';
import { parseSentryDsn } from './monitoring.js';
import { getTryonProviderStatus } from './tryonProvider.js';

function checkOptionalBaseUrl(rawUrl) {
  if (!rawUrl) return { configured: false, valid: true };
  const trimmed = String(rawUrl).trim().replace(/\/+$/, '');
  const check = validateStandardHttpUrl(trimmed);
  if (!check.ok) return { configured: true, valid: false, reason: check.error };
  const parsed = new URL(check.url);
  if (parsed.search || parsed.hash) {
    return { configured: true, valid: false, reason: 'URL must not include query parameters or hash fragments' };
  }
  return { configured: true, valid: true };
}

/**
 * Evaluates production readiness across security, database, affiliate IDs, VTON, and monitoring.
 */
export function runDeploymentPreflight(rawEnv = process.env) {
  const checks = [];
  let env;
  try {
    env = getEnv(rawEnv);
    checks.push({
      id: 'security_env',
      status: 'pass',
      message: `Config validated (${env.nodeEnv}, storage=${env.storageMode})`,
    });
  } catch (err) {
    checks.push({
      id: 'security_env',
      status: 'fail',
      message: err.message,
    });
    return { ready: false, blockers: [err.message], warnings: [], checks };
  }

  const blockers = [];
  const warnings = [];

  if (env.storageMode === 'postgres' && !env.databaseUrl) {
    blockers.push('STORAGE_MODE=postgres requires DATABASE_URL to be configured');
    checks.push({ id: 'database', status: 'fail', message: 'STORAGE_MODE=postgres without DATABASE_URL' });
  } else if (env.nodeEnv === 'production') {
    if (env.storageMode === 'memory') {
      blockers.push('STORAGE_MODE=memory is ephemeral and unsafe for production; configure postgres');
      checks.push({ id: 'database', status: 'fail', message: 'STORAGE_MODE=memory blocked in production' });
    } else if (!env.databaseUrl) {
      blockers.push('DATABASE_URL must be configured in production');
      checks.push({ id: 'database', status: 'fail', message: 'DATABASE_URL missing' });
    } else if (!env.pgSsl && !/localhost|127\.0\.0\.1/i.test(env.databaseUrl)) {
      warnings.push('PG_SSL is false for an external DATABASE_URL; enable PG_SSL=true for encrypted DB connections');
      checks.push({ id: 'database', status: 'warn', message: 'PG_SSL disabled for external DB' });
    } else {
      checks.push({ id: 'database', status: 'pass', message: 'DATABASE_URL & SSL posture configured' });
    }
    if (!env.trustProxy) {
      warnings.push('TRUST_PROXY is disabled; set TRUST_PROXY=1 behind Railway/Render/Cloudflare');
    }
  } else {
    checks.push({ id: 'database', status: 'pass', message: `Non-production storage mode: ${env.storageMode}` });
  }

  for (const [label, val] of [
    ['TRYON_REFERENCE_BASE_URL', env.tryon.referenceBaseUrl],
    ['CDN_ASSET_BASE_URL', env.cdnAssetBaseUrl],
  ]) {
    const res = checkOptionalBaseUrl(val);
    if (res.configured && !res.valid) {
      warnings.push(`${label} is invalid (${res.reason}) and will be ignored cleanly`);
    }
  }

  const netAudit = auditAffiliateNetworks(env);
  checks.push({
    id: 'affiliate_networks',
    status: netAudit.allNetworksProductionReady ? 'pass' : 'warn',
    message: `${netAudit.activeCount}/${netAudit.totalNetworks} affiliate networks active (${netAudit.placeholderCount} placeholder)`,
  });
  if (!netAudit.allNetworksProductionReady) {
    warnings.push(`${netAudit.placeholderCount} affiliate publisher IDs still use placeholder values`);
  }

  const tryonStatus = getTryonProviderStatus(env.tryon);
  checks.push({
    id: 'tryon_provider',
    status: tryonStatus.ready ? 'pass' : 'fail',
    message: `Provider '${tryonStatus.provider}' ready=${tryonStatus.ready}`,
  });
  if (!tryonStatus.ready) {
    blockers.push(`Try-on provider '${tryonStatus.provider}' is not ready (check API key and cost caps)`);
  }

  const sentryValid = parseSentryDsn(env.monitoring.sentryDsn).ok;
  checks.push({
    id: 'monitoring',
    status: sentryValid ? 'pass' : 'warn',
    message: sentryValid ? 'Sentry DSN configured & validated' : 'SENTRY_DSN not configured (local alerts only)',
  });
  if (env.nodeEnv === 'production' && !sentryValid) {
    warnings.push('SENTRY_DSN is unset; 5xx errors will log in-memory only');
  }

  return {
    ready: blockers.length === 0,
    environment: env.nodeEnv,
    blockers,
    warnings,
    checks,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = runDeploymentPreflight(process.env);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ready) process.exit(1);
}
