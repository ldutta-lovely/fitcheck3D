import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runDeploymentPreflight } from '../src/services/preflight.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Day 29 Deployment: Preflight catches unsafe production config and passes complete production env', async () => {
  const missingDb = runDeploymentPreflight({
    NODE_ENV: 'production',
    AUTH_SECRET: 'super-strong-production-secret-32chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
  });
  assert.equal(missingDb.ready, false);
  assert.ok(missingDb.blockers.some((b) => b.includes('DATABASE_URL')));

  const fullProd = runDeploymentPreflight({
    NODE_ENV: 'production',
    STORAGE_MODE: 'postgres',
    DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/fitcheck',
    PG_SSL: 'true',
    TRUST_PROXY: '1',
    AUTH_SECRET: 'super-strong-production-secret-32chars!',
    CORS_ORIGIN: 'https://fitcheck3d.app',
    AMAZON_TAG: 'fitcheck-21',
    CUELINKS_PID: '998877',
    ADMITAD_CODE: 'adm_live',
    MEESHO_CREATOR_ID: 'fc_creator',
    TRYON_PROVIDER: 'fashn',
    TRYON_API_KEY: 'live-fashn-key',
    SENTRY_DSN: 'https://pub@o1.ingest.sentry.io/1',
  });
  assert.equal(fullProd.ready, true);
  assert.equal(fullProd.blockers.length, 0);
  assert.equal(fullProd.warnings.length, 0);

  // Verify container and PaaS deploy manifests exist and target /api/health/ready
  const dockerfile = await fs.readFile(path.resolve(__dirname, '../Dockerfile'), 'utf8');
  assert.match(dockerfile, /USER node/);
  assert.match(dockerfile, /\/api\/health\/ready/);

  const renderYaml = await fs.readFile(path.resolve(__dirname, '../render.yaml'), 'utf8');
  assert.match(renderYaml, /healthCheckPath:\s*\/api\/health\/ready/);

  const railwayJson = JSON.parse(await fs.readFile(path.resolve(__dirname, '../railway.json'), 'utf8'));
  assert.equal(railwayJson.deploy.healthcheckPath, '/api/health/ready');
});
