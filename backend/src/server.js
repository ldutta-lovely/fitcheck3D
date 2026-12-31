import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { createBackupScheduler, createDatabaseBackup } from './db/backup.js';
import { getPool } from './db/pool.js';
import { createStore } from './db/store.js';
import { createMonitor } from './services/monitoring.js';

const env = getEnv();
const store = createStore({ env });
const monitor = createMonitor({ env });
const backupScheduler =
  store.mode === 'postgres'
    ? createBackupScheduler({
        backupFn: () =>
          createDatabaseBackup({
            pool: getPool(env),
            backupDir: env.monitoring.backupDir,
            retentionDays: env.monitoring.backupRetentionDays,
          }),
        intervalMs: env.monitoring.backupScheduleIntervalMs,
        monitor,
      })
    : null;
const app = createApp({ store, env, monitor, backupScheduler });

const host = process.env.HOST || '0.0.0.0';
const server = app.listen(env.port, host, () => {
  if (backupScheduler?.start()) {
    console.log(
      `[fitcheck-3d-backend] backup scheduler active every ${env.monitoring.backupScheduleIntervalMs}ms`
    );
  }
  console.log(
    `[fitcheck-3d-backend] listening on http://${host}:${env.port} (${env.nodeEnv}, storage=${store.mode})`
  );
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[fitcheck-3d-backend] received ${signal}, shutting down...`);
  backupScheduler?.stop();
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
