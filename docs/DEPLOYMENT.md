# FitCheck 3D — Production Deployment & CDN Guide (Days 27–29)

## Container & PaaS Targets
- **Docker:** [backend/Dockerfile](../backend/Dockerfile) runs non-root (`USER node`), exposes `4000`, and probes `/api/health/ready`.
- **Render:** [backend/render.yaml](../backend/render.yaml) runs `npm run migrate && npm start` with `/api/health/ready` health checks.
- **Railway:** [backend/railway.json](../backend/railway.json) configures Dockerfile builds, automatic restarts, and `/api/health/ready` readiness checks.

## Required Production Environment Variables
```env
NODE_ENV=production
STORAGE_MODE=postgres
DATABASE_URL=postgresql://...
PG_SSL=true
TRUST_PROXY=1
CORS_ORIGIN=https://fitcheck3d.app
AUTH_SECRET=<32+-char-random-secret>
PARTNER_CONSOLE_KEY=<24+-char-secret>
AMAZON_TAG=<your-tag-21>
CUELINKS_PID=<your-pid>
ADMITAD_CODE=<your-code>
MEESHO_CREATOR_ID=<your-creator-id>
TRYON_PROVIDER=fashn
TRYON_API_KEY=<provider-key>
SENTRY_DSN=<https://...@...sentry.io/...>
CDN_ASSET_BASE_URL=https://cdn.fitcheck3d.app
```

## Pre-Deploy Preflight & Automated Backups
```bash
cd backend
npm run preflight   # validates env secrets, CORS lock-down, network IDs, VTON & Sentry readiness
npm run migrate     # applies migrations 001..003 idempotently
npm run seed        # seeds 120 catalog items + 7 brand size charts
npm run backup      # writes gzipped JSON DB backup + SHA-256 manifest to BACKUP_DIR
```

## CDN / Custom Domain TLS Recommendations
1. Map `api.fitcheck3d.app` to your Render/Railway custom domain with Full (Strict) TLS.
2. Honor backend `Cache-Control` & `ETag` headers cleanly:
   - `/api/tryon/assets/:key` -> `public, max-age=604800, stale-while-revalidate=2592000, immutable` (`Cross-Origin-Resource-Policy: cross-origin`)
   - `/api/image-proxy` & `/api/tryon/references/:gender/:band/preview` -> `public, max-age=86400, stale-while-revalidate=604800`
   - `/api/catalog` & `/api/size-charts` -> `public, max-age=300..3600`
   - Never cache `/api/partner/*`, `/api/tryon/quota`, `/api/affiliate/networks`, or `/api/auth/*`.
