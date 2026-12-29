import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { createStore } from './db/store.js';

const env = getEnv();
const store = createStore({ env });
const app = createApp({ store, env });

const host = process.env.HOST || '0.0.0.0';
const server = app.listen(env.port, host, () => {
  console.log(
    `[fitcheck-3d-backend] listening on http://${host}:${env.port} (${env.nodeEnv}, storage=${store.mode})`
  );
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[fitcheck-3d-backend] received ${signal}, shutting down...`);
  const forceTimer = setTimeout(() => {
    console.error('[fitcheck-3d-backend] forced exit after shutdown timeout');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async () => {
    clearTimeout(forceTimer);
    try {
      await store.close();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
