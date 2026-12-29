import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { createStore } from './db/store.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createAuthRouter } from './routes/auth.js';
import { createAffiliateRouter } from './routes/affiliate.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createClicksRouter } from './routes/clicks.js';
import { createImageProxyRouter } from './routes/imageProxy.js';
import { createLegalRouter } from './routes/legal.js';
import { createLooksRouter } from './routes/looks.js';
import { createParseUrlRouter } from './routes/parseUrl.js';
import { createPartnerRouter } from './routes/partner.js';
import { createProfilesRouter } from './routes/profiles.js';
import { createSizeChartsRouter } from './routes/sizeCharts.js';
import { createTryonRouter } from './routes/tryon.js';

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
} = {}) {
  const activeStore = store || createStore({ env });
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
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Partner-Key'],
      credentials: !hasWildcardOrigin,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'fitcheck-3d-backend',
      version: '1.0.0',
      roadmapDay: 20,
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

      res.status(200).json({
        status: 'ok',
        service: 'fitcheck-3d-backend',
        environment: env.nodeEnv,
        storageMode: activeStore.mode,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        database,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1', (_req, res) => {
    res.json({
      version: 'v1',
      status: 'week-4-tryon-qa-ready',
      contractDoc: 'docs/API_CONTRACT_V1.md',
      endpoints: {
        health: ['GET /api/health'],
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
        sizeCharts: ['GET /api/size-charts', 'POST /api/size-charts/match'],
        parseUrl: ['POST /api/parse-url'],
        media: ['GET /api/image-proxy'],
        tryon: [
          'GET /api/tryon/providers',
          'GET /api/tryon/references',
          'GET /api/tryon/references/:gender/:band/preview',
          'GET /api/tryon/quota',
          'POST /api/tryon',
          'GET /api/tryon/:id',
          'GET /api/tryon/assets/:key',
        ],
        affiliate: [
          'POST /api/affiliate/rewrite',
          'POST /api/clicks',
          'GET /api/stats',
        ],
      },
      planned: [],
    });
  });

  app.use('/api/auth', authLimiter, createAuthRouter({ store: activeStore, env, requireAuth }));
  app.use('/api/profiles', createProfilesRouter({ store: activeStore, requireAuth }));
  app.use('/api/looks', createLooksRouter({ store: activeStore, requireAuth }));
  app.use('/api/catalog', createCatalogRouter({ store: activeStore, env }));
  app.use('/api/size-charts', createSizeChartsRouter({ store: activeStore }));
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
  app.use('/api/partner', clickLimiter, createPartnerRouter({ store: activeStore, env, requirePartner }));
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
      path: req.originalUrl,
    });
  });

  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Malformed JSON request body',
        code: 'INVALID_JSON',
      });
    }
    const status = err.statusCode || 500;
    return res.status(status).json({
      error: status >= 500 ? 'Internal Server Error' : err.message,
      code: status >= 500 ? 'INTERNAL_ERROR' : err.code || 'REQUEST_ERROR',
    });
  });

  return app;
}
