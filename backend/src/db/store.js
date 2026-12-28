import { getEnv } from '../config/env.js';
import { createMemoryStore } from './memoryStore.js';
import { createPgStore } from './pgStore.js';
import { checkDatabaseHealth, closePool, getPool } from './pool.js';

/**
 * Resolves the active persistence store (`postgres` or `memory`).
 */
export function createStore({ env = getEnv() } = {}) {
  const useMemory =
    env.storageMode === 'memory' ||
    (env.storageMode === 'auto' && !env.databaseUrl);

  if (useMemory) {
    return createMemoryStore();
  }

  const pool = getPool();
  if (!pool) {
    throw new Error('STORAGE_MODE=postgres requires DATABASE_URL to be configured.');
  }

  return createPgStore(pool, checkDatabaseHealth, closePool);
}
