import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { checkDatabaseHealth, closePool } from './db/pool.js';

const env = getEnv();
const app = createApp({
  dbHealthCheck: checkDatabaseHealth,
  env,
});

const server = app.listen(env.port, () => {
  console.log(`[fitcheck-3d-backend] listening on http://localhost:${env.port} (${env.nodeEnv})`);
});

async function shutdown(signal) {
  console.log(`[fitcheck-3d-backend] received ${signal}, shutting down...`);
  server.close(async () => {
    try {
      await closePool();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
