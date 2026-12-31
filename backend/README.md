# FitCheck 3D — Backend API (Node/Express + Postgres)

Complete 35-Day (`v1.0` launch Days 1–30 + `v1.1` Days 31–35) implementation for the Member 2 (Backend, Data & Affiliate Ops) roadmap.

## Setup

```bash
cd backend
cp .env.example .env
npm install
npm run migrate   # applies backend/migrations/001_initial_schema.sql when DATABASE_URL is configured
npm run dev
```

*(On Windows PowerShell if `npm` scripts are restricted by execution policy, use `npm.cmd`.)*

## Storage Modes

- `STORAGE_MODE=auto` *(default)*: Uses PostgreSQL when `DATABASE_URL` is set, or falls back to the in-memory store for zero-DB local testing.
- `STORAGE_MODE=postgres`: Enforces PostgreSQL (`DATABASE_URL` required).
- `STORAGE_MODE=memory`: Forces the in-memory store.

## Scripts

- `npm run dev` — Start the Express server with `--watch` auto-reload on port `4000`.
- `npm start` — Start the Express server in production mode.
- `npm run migrate` — Apply pending SQL migrations in `migrations/`.
- `npm run seed` — Idempotently seed 7 brand size charts and 120 Women & Men catalog products.
- `npm run backup` — Create gzipped PostgreSQL JSON backup + SHA-256 manifest and prune old archives.
- `npm run preflight` — Validate production env secrets, CORS lock-down, affiliate IDs, VTON, and Sentry readiness.
- `npm run verify:launch` — Run end-to-end launch verification across health, attribution, clicks, and try-on assets.
- `npm test` — Run all backend unit and API integration tests (`node --test`).

## Locked Endpoints (Weeks 1–7 / v1.1)

See [../docs/API_CONTRACT_V1.md](../docs/API_CONTRACT_V1.md) and [../docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) for full JSON schemas, CDN headers, deployment config, and error envelopes:

- `GET /`, `GET /api/health`, `GET /api/health/ready`, `GET /api/v1`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST /api/profiles`, `GET/PUT/DELETE /api/profiles/:id`
- `GET/POST /api/looks`, `GET/PUT/DELETE /api/looks/:id`
- `GET /api/catalog`, `GET /api/catalog/:id` *(supports optional `?currency=INR|USD|GBP|EUR|AED`)*
- `GET /api/currencies`, `GET /api/currencies/convert` *(FX pricing & locale catalog)*
- `GET /api/size-charts`, `POST /api/size-charts/match`
- `GET /api/advisor/palettes`, `POST /api/advisor/colors` *(AI color harmony & outfit recommendations)*
- `POST /api/parse-url` *(OpenGraph + JSON-LD + slug fallback + opt-in FX conversion + TTL cache + 15 rpm limit)*
- `GET /api/image-proxy` *(SSRF-hardened raster thumbnail proxy with MIME + magic-bytes checks)*
- `GET /api/tryon/providers`, `GET /api/tryon/references`, `GET /api/tryon/references/:gender/:band/preview`, `GET /api/tryon/quota`
- `POST /api/tryon` *(async jobs, TTL cache `X-Cache: HIT|MISS`, daily user/anon & spend quotas, 30 rpm limit)*, `POST /api/tryon/webhook/:provider` *(HMAC-SHA256 verified callbacks)*, `GET /api/tryon/:id`, `GET /api/tryon/assets/:key`
- `GET /api/legal`, `GET /api/legal/:slug`, `GET /legal/:slug` *(Privacy, Terms, Affiliate Disclosure in JSON & sanitized HTML)*
- `GET /api/affiliate/networks`, `POST /api/affiliate/verify`, `POST /api/affiliate/rewrite`, `POST /api/clicks`, `GET /api/stats`
- `GET /api/partner/overview`, `GET /api/partner/clicks`, `GET /api/partner/metrics`, `GET /api/partner/backups`, `POST /api/partner/backups/run` *(Role/Key protected analytics, CVR projections, CSV export, telemetry & verified backups)*
