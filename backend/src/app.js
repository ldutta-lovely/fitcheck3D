import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { createStore } from './db/store.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createAdvisorRouter } from './routes/advisor.js';
import { createAuthRouter } from './routes/auth.js';
import { createAffiliateRouter } from './routes/affiliate.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createClicksRouter } from './routes/clicks.js';
import { createCurrenciesRouter } from './routes/currencies.js';
import { createImageProxyRouter } from './routes/imageProxy.js';
import { createLegalRouter } from './routes/legal.js';
import { createLooksRouter } from './routes/looks.js';
import { createParseUrlRouter } from './routes/parseUrl.js';
import { createPartnerRouter } from './routes/partner.js';
import { createProfilesRouter } from './routes/profiles.js';
import { createSizeChartsRouter } from './routes/sizeCharts.js';
import { createTryonRouter } from './routes/tryon.js';
import { createMonitor } from './services/monitoring.js';

/**
 * Builds the Express application with Days 1–5 routes, CORS, security headers, and error handling.
 */
export function createApp({
  store,
  dbHealthCheck,
  env = getEnv(),
  enableRateLimit,
  fetchImpl,
  lookupFn,
  skipDnsCheck,
  monitor: injectedMonitor,
  backupScheduler = null,
} = {}) {
  const activeStore = store || createStore({ env });
  const monitor = injectedMonitor || createMonitor({ env, fetchImpl });
  const { requireAuth, optionalAuth, requirePartner } = createAuthMiddleware(env.authSecret, {
    partnerConsoleKey: env.partnerConsoleKey,
  });
  const useRateLimit = enableRateLimit ?? env.nodeEnv !== 'test';
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30, enabled: useRateLimit });
  const clickLimiter = createRateLimiter({ windowMs: 60_000, max: 120, enabled: useRateLimit });
  const parseLimiter = createRateLimiter({ windowMs: 60_000, max: 15, enabled: useRateLimit });
  const tryonLimiter = createRateLimiter({ windowMs: 60_000, max: 30, enabled: useRateLimit });
  const app = express();

  app.disable('x-powered-by');
  if (env.trustProxy) {
    app.set('trust proxy', env.trustProxy);
  }
  app.use(helmet());
  app.use(monitor.requestMetricsMiddleware);
  const hasWildcardOrigin = env.corsOrigins.includes('*');
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (hasWildcardOrigin) return callback(null, '*');
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Partner-Key', 'X-Webhook-Signature', 'X-Tryon-Signature'],
      credentials: !hasWildcardOrigin,
    })
  );
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        if (buf && buf.length > 0) {
          req.rawBody = buf;
        }
      },
    })
  );

  const hasNullByte = (value, depth = 0) => {
    if (depth > 10 || value === null || value === undefined) return false;
    if (typeof value === 'string') return value.includes('\0');
    if (Array.isArray(value)) return value.some((item) => hasNullByte(item, depth + 1));
    if (typeof value === 'object') {
      return Object.entries(value).some(([k, v]) => k.includes('\0') || hasNullByte(v, depth + 1));
    }
    return false;
  };
  app.use((req, res, next) => {
    if (hasNullByte(req.query) || hasNullByte(req.params) || hasNullByte(req.body)) {
      return res.status(400).json({
        error: 'Invalid characters (null bytes) in request input',
        code: 'VALIDATION_ERROR',
      });
    }
    return next();
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'fitcheck-3d-backend',
      version: '1.1.0',
      roadmapDay: 35,
      storageMode: activeStore.mode,
      status: 'ok',
      docs: '/api/v1',
      health: '/api/health',
    });
  });

  app.get('/api/health', async (_req, res, next) => {
    try {
      const database = dbHealthCheck
        ? await dbHealthCheck()
        : await activeStore.healthCheck();

      const safeDatabase =
        env.nodeEnv === 'production' && database?.error
          ? { ...database, error: 'Database connectivity check failed' }
          : database;

      const snap = monitor.getMetricsSnapshot();
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        status: 'ok',
        service: 'fitcheck-3d-backend',
        environment: env.nodeEnv,
        storageMode: activeStore.mode,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        database: safeDatabase,
        monitoring: {
          status: snap.status,
          sentryConfigured: snap.sentryConfigured,
          alertLatencyThresholdMs: snap.alertLatencyThresholdMs,
          p95LatencyMs: snap.latencyMs.p95,
          errors5xx: snap.requests.errors5xx,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/health/ready', async (_req, res, next) => {
    try {
      const database = dbHealthCheck
        ? await dbHealthCheck()
        : await activeStore.healthCheck();
      const ready = Boolean(database?.ok);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(ready ? 200 : 503).json({
        ready,
        status: ready ? 'ok' : 'unavailable',
        storageMode: activeStore.mode,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1', (_req, res) => {
    res.json({
      version: 'v1.1',
      status: 'v1.1-ready',
      contractDoc: 'docs/API_CONTRACT_V1.md',
      endpoints: {
        health: ['GET /api/health', 'GET /api/health/ready'],
        auth: ['POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/me'],
        profiles: [
          'GET /api/profiles',
          'POST /api/profiles',
          'GET /api/profiles/:id',
          'PUT /api/profiles/:id',
          'DELETE /api/profiles/:id',
        ],
        looks: [
          'GET /api/looks',
          'POST /api/looks',
          'GET /api/looks/:id',
          'PUT /api/looks/:id',
          'DELETE /api/looks/:id',
        ],
        catalog: ['GET /api/catalog', 'GET /api/catalog/:id'],
        currencies: ['GET /api/currencies', 'GET /api/currencies/convert'],
        sizeCharts: ['GET /api/size-charts', 'POST /api/size-charts/match'],
        advisor: ['GET /api/advisor/palettes', 'POST /api/advisor/colors'],
        parseUrl: ['POST /api/parse-url'],
        media: ['GET /api/image-proxy'],
        tryon: [
          'GET /api/tryon/providers',
          'GET /api/tryon/references',
          'GET /api/tryon/references/:gender/:band/preview',
          'GET /api/tryon/quota',
          'POST /api/tryon',
          'POST /api/tryon/webhook/:provider',
          'GET /api/tryon/:id',
          'GET /api/tryon/assets/:key',
        ],
        affiliate: [
          'GET /api/affiliate/networks',
          'POST /api/affiliate/verify',
          'POST /api/affiliate/rewrite',
          'POST /api/clicks',
          'GET /api/stats',
        ],
        legal: [
          'GET /api/legal',
          'GET /api/legal/:slug',
          'GET /legal/:slug',
        ],
        partner: [
          'GET /api/partner/overview',
          'GET /api/partner/clicks',
          'GET /api/partner/metrics',
          'GET /api/partner/backups',
          'POST /api/partner/backups/run',
        ],
      },
      planned: [],
    });
  });

  app.use('/api/auth', authLimiter, createAuthRouter({ store: activeStore, env, requireAuth }));
  app.use('/api/profiles', createProfilesRouter({ store: activeStore, requireAuth }));
  app.use('/api/looks', createLooksRouter({ store: activeStore, requireAuth }));
  app.use('/api/catalog', createCatalogRouter({ store: activeStore, env }));
  app.use('/api/currencies', createCurrenciesRouter({ env }));
  app.use('/api/size-charts', createSizeChartsRouter({ store: activeStore }));
  app.use('/api/advisor', createAdvisorRouter({ store: activeStore, env }));
  app.use(
    '/api/tryon',
    createTryonRouter({
      store: activeStore,
      env,
      fetchImpl,
      lookupFn,
      skipDnsCheck,
      optionalAuth,
      postLimiter: tryonLimiter,
    })
  );
  app.use('/api/legal', createLegalRouter({ env, defaultFormat: 'json' }));
  app.use('/legal', createLegalRouter({ env, defaultFormat: 'html' }));
  app.use('/api/affiliate', clickLimiter, createAffiliateRouter({ env }));
  app.use(
    '/api/partner',
    clickLimiter,
    createPartnerRouter({ store: activeStore, env, requirePartner, monitor, backupScheduler })
  );
  app.use(
    '/api/parse-url',
    parseLimiter,
    createParseUrlRouter({ store: activeStore, env, fetchImpl, lookupFn, skipDnsCheck })
  );
  app.use(
    '/api/image-proxy',
    clickLimiter,
    createImageProxyRouter({
      fetchImpl,
      lookupFn,
      skipDnsCheck: skipDnsCheck ?? (env.nodeEnv === 'test' && !lookupFn),
    })
  );
  app.use('/api', clickLimiter, createClicksRouter({ store: activeStore, optionalAuth }));

  app.use((req, res) => {
    res.status(404).json({
      error: 'Not Found',
      code: 'NOT_FOUND',
      path: String(req.originalUrl || '').slice(0, 200),
    });
  });

  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Malformed JSON request body',
        code: 'INVALID_JSON',
      });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'Request payload too large',
        code: 'PAYLOAD_TOO_LARGE',
      });
    }
    const status = err.statusCode || 500;
    if (status >= 500) {
      void monitor.reportError(err, { method: req.method, path: req.originalUrl || req.url });
    }
    return res.status(status).json({
      error: status >= 500 ? 'Internal Server Error' : err.message,
      code: status >= 500 ? 'INTERNAL_ERROR' : err.code || 'REQUEST_ERROR',
    });
  });

  return app;
}
