import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';

/**
 * Builds the Express application with health, API index, CORS, security headers, and error handling.
 */
export function createApp({ dbHealthCheck, env = getEnv() } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl/tests) and configured web origins
        if (!origin || env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'fitcheck-3d-backend',
      version: '1.0.0',
      roadmapDay: 1,
      status: 'ok',
      docs: '/api/v1',
      health: '/api/health',
    });
  });

  app.get('/api/health', async (_req, res, next) => {
    try {
      const database = dbHealthCheck
        ? await dbHealthCheck()
        : { ok: false, status: 'unconfigured' };

      res.status(200).json({
        status: 'ok',
        service: 'fitcheck-3d-backend',
        environment: env.nodeEnv,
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
      status: 'foundation-ready',
      roadmap: {
        day1: 'Backend & Repo Setup (active)',
        planned: [
          'POST /api/auth/register & /api/auth/login (Day 3)',
          'GET/PUT /api/profiles & /api/looks (Day 3)',
          'POST /api/clicks & GET /api/stats (Day 4)',
          'GET /api/catalog (Day 7)',
          'POST /api/parse-url (Day 11)',
          'POST /api/tryon & GET /api/tryon/:id (Day 17)',
        ],
      },
    });
  });

  app.use((req, res) => {
    res.status(404).json({
      error: 'Not Found',
      path: req.originalUrl,
    });
  });

  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    res.status(status).json({
      error: status >= 500 ? 'Internal Server Error' : err.message,
    });
  });

  return app;
}
