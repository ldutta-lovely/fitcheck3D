import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { createStore } from './db/store.js';

const env = getEnv();
const store = createStore({ env });
const app = createApp({ store, env });

const server = app.listen(env.port, () => {
  console.log(
    `[fitcheck-3d-backend] listening on http://localhost:${env.port} (${env.nodeEnv}, storage=${store.mode})`
  );
});

async function shutdown(signal) {
  console.log(`[fitcheck-3d-backend] received ${signal}, shutting down...`);
  server.close(async () => {
    try {
      await store.close();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
