import crypto from 'node:crypto';
import { validateStandardHttpUrl } from '../utils/validators.js';

/**
 * Validates and extracts endpoint details from a Sentry HTTPS DSN (`https://<key>@<host>/<projectId>`).
 */
export function parseSentryDsn(rawDsn) {
  if (!rawDsn || typeof rawDsn !== 'string') return { ok: false };
  const trimmed = rawDsn.trim();
  if (!trimmed) return { ok: false };
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return { ok: false };
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId || !/^[a-zA-Z0-9_-]+$/.test(projectId)) {
      return { ok: false };
    }
    const baseCheck = validateStandardHttpUrl(`https://${u.hostname}${u.port ? `:${u.port}` : ''}/`);
    if (!baseCheck.ok) return { ok: false };
    return {
      ok: true,
      host: u.hostname,
      projectId,
      storeUrl: `https://${u.hostname}/api/${projectId}/store/`,
      authHeader: `Sentry sentry_version=7, sentry_client=fitcheck3d-backend/1.0.0, sentry_key=${publicKey}`,
    };
  } catch {
    return { ok: false };
  }
}

function computePercentile(sortedNums, p) {
  if (sortedNums.length === 0) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return Math.round(sortedNums[idx] * 100) / 100;
}

function scrubSensitiveText(raw) {
  return String(raw || 'Unhandled server error')
    .replace(/:\/\/[^@\s/]+@/g, '://[REDACTED]@')
    .replace(/\b(Bearer|Key|Token)\s+[^\s,;]+/gi, '$1 [REDACTED]')
    .slice(0, 240);
}

/**
 * Lightweight observability service tracking latency percentiles, slow-request alerts,
 * optional Sentry error reporting, and optional webhook alerts.
 */
export function createMonitor({ env, fetchImpl = globalThis.fetch, alertCooldownMs = 60_000 } = {}) {
  const monCfg = env?.monitoring || {};
  const alertLatencyThresholdMs = Number(monCfg.alertLatencyMs || 1500);
  const sentry = parseSentryDsn(monCfg.sentryDsn);
  const webhookCheck = monCfg.alertWebhookUrl ? validateStandardHttpUrl(monCfg.alertWebhookUrl) : { ok: false };
  const webhookUrl = webhookCheck.ok ? webhookCheck.url : null;

  const latencySamples = [];
  const alerts = [];
  const recent5xxTimestamps = [];
  const lastWebhookByType = new Map();
  let totalRequests = 0;
  let errors4xx = 0;
  let errors5xx = 0;
  let slowRequests = 0;

  function pushAlert(alert) {
    alerts.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...alert,
    });
    if (alerts.length > 50) alerts.length = 50;
  }

  async function dispatchExternalAlert(payload) {
    if (!fetchImpl || !webhookUrl) return;
    const now = Date.now();
    const lastSent = lastWebhookByType.get(payload.type) || 0;
    if (alertCooldownMs > 0 && now - lastSent < alertCooldownMs) return;
    lastWebhookByType.set(payload.type, now);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      await fetchImpl(webhookUrl, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[FitCheck3D:${env?.nodeEnv || 'dev'}] ${payload.type}: ${payload.message}`,
          ...payload,
        }),
      });
    } catch {
      // Never break main API request flow when telemetry endpoint fails
    } finally {
      clearTimeout(timer);
    }
  }

  async function reportError(err, context = {}) {
    const safeMsg = scrubSensitiveText(err?.message);
    const safePath = scrubSensitiveText(context.path || '').slice(0, 120);
    const safeMethod = String(context.method || 'UNKNOWN').slice(0, 16);

    pushAlert({
      level: 'error',
      type: 'SERVER_ERROR',
      method: safeMethod,
      path: safePath,
      statusCode: Number(err?.statusCode || 500),
      message: safeMsg,
    });

    if (fetchImpl && sentry.ok) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      try {
        await fetchImpl(sentry.storeUrl, {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Sentry-Auth': sentry.authHeader,
          },
          body: JSON.stringify({
            event_id: crypto.randomUUID().replace(/-/g, ''),
            timestamp: new Date().toISOString(),
            platform: 'node',
            level: 'error',
            environment: env?.nodeEnv || 'development',
            release: 'fitcheck-3d-backend@1.0.0',
            message: safeMsg,
            exception: {
              values: [{ type: err?.name || 'Error', value: safeMsg }],
            },
            request: {
              method: safeMethod,
              url: safePath,
            },
          }),
        });
      } catch {
        // Non-fatal telemetry failure
      } finally {
        clearTimeout(timer);
      }
    }

    await dispatchExternalAlert({
      type: 'SERVER_ERROR',
      method: safeMethod,
      path: safePath,
      message: safeMsg,
    });
  }

  function recordRequest({ method, path, statusCode, durationMs }) {
    totalRequests += 1;
    if (statusCode >= 500) {
      errors5xx += 1;
      recent5xxTimestamps.push(Date.now());
      if (recent5xxTimestamps.length > 200) recent5xxTimestamps.shift();
    } else if (statusCode >= 400) {
      errors4xx += 1;
    }

    latencySamples.push(durationMs);
    if (latencySamples.length > 500) latencySamples.shift();

    if (durationMs >= alertLatencyThresholdMs) {
      slowRequests += 1;
      const cleanPath = String(path || '').split('?')[0].slice(0, 120);
      pushAlert({
        level: 'warn',
        type: 'LATENCY_THRESHOLD_EXCEEDED',
        method,
        path: cleanPath,
        statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        message: `Slow request (${Math.round(durationMs)}ms >= ${alertLatencyThresholdMs}ms)`,
      });
      void dispatchExternalAlert({
        type: 'LATENCY_THRESHOLD_EXCEEDED',
        method,
        path: cleanPath,
        durationMs: Math.round(durationMs),
        message: `Latency alert on ${method} ${cleanPath}`,
      });
    }
  }

  function requestMetricsMiddleware(req, res, next) {
    const startNs = process.hrtime.bigint();
    const origEnd = res.end;
    res.end = function wrappedEnd(...args) {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      if (!res.headersSent) {
        res.setHeader('X-Response-Time', `${Math.round(durationMs * 100) / 100}ms`);
      }
      res.end = origEnd;
      const ret = origEnd.apply(this, args);
      recordRequest({
        method: req.method,
        path: req.originalUrl || req.url,
        statusCode: res.statusCode,
        durationMs,
      });
      return ret;
    };
    return next();
  }

  function getMetricsSnapshot() {
    const sorted = [...latencySamples].sort((a, b) => a - b);
    const maxLatency = sorted.length > 0 ? Math.round(sorted[sorted.length - 1] * 100) / 100 : 0;
    const cutoffMs = Date.now() - 300_000;
    while (recent5xxTimestamps.length > 0 && recent5xxTimestamps[0] < cutoffMs) {
      recent5xxTimestamps.shift();
    }
    return {
      status: recent5xxTimestamps.length > 0 ? 'degraded' : 'healthy',
      uptimeSeconds: Math.round(process.uptime()),
      sentryConfigured: sentry.ok,
      webhookConfigured: Boolean(webhookUrl),
      alertLatencyThresholdMs,
      requests: {
        total: totalRequests,
        errors4xx,
        errors5xx,
        slowRequests,
        sampleWindow: sorted.length,
      },
      latencyMs: {
        p50: computePercentile(sorted, 50),
        p95: computePercentile(sorted, 95),
        max: maxLatency,
      },
      recentAlerts: alerts.slice(0, 20),
    };
  }

  return {
    requestMetricsMiddleware,
    reportError,
    recordRequest,
    getMetricsSnapshot,
  };
}
