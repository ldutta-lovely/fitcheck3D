# FitCheck 3D — 30-Day Launch Roadmap (Member 2: Backend, Data & Affiliate Ops)

**Stack:** Node.js + Express + PostgreSQL  
**Schedule:** 6 Weeks · 30 Working Days (~2–3 hrs/day)

## Week 1 (Days 1–5) — Backend Foundation & Database Schema
- [x] **Day 1 — Backend & Repo Setup:** Set up Node/Express + Postgres backend (`backend/`), environment variables (`.env.example`), local dev/test scripts, and GitHub `back-end` branch. *(Done looks like: Running API)*
- [x] **Day 2 — Database Schema Design:** Created SQL migration (`backend/migrations/001_initial_schema.sql`) and runner (`backend/src/db/migrate.js`) for `users`, `body_profiles`, `saved_looks`, `catalog_items`, `brand_size_charts`, and `affiliate_clicks`.
- [x] **Day 3 — Auth & Profile/Look APIs:** Implemented `scrypt` + HS256 JWT auth (`/api/auth/register`, `/login`, `/me`) and ownership-checked CRUD endpoints (`/api/profiles`, `/api/looks`).
- [x] **Day 4 — Click Tracking Endpoints:** Built `POST /api/clicks` and `GET /api/stats` to record outbound affiliate clicks server-side with `subId`, hashed IP, referrer, size, and platform breakdown.
- [x] **Day 5 — Team Sync #1 (API Contract):** Locked JSON schemas, CORS rules, error envelopes, and Bearer auth headers in `docs/API_CONTRACT_V1.md` and `GET /api/v1`.

## Week 2 (Days 6–10) — Brand Size Charts & Real Catalog
- [x] **Day 6 — Brand Size Chart Research:** Normalized cm size tables in `backend/data/brandSizeCharts.js` for Levi's, H&M, Zara, Anouk, Libas, Roadster, Snitch, and Standard fallback (`GET /api/size-charts`, `POST /api/size-charts/match`).
- [x] **Day 7 — Catalog API & Filtering:** Built `GET /api/catalog` & `GET /api/catalog/:id` supporting gender, platform, slot, style, brand, search query `q`, price bounds, sorting, pagination, and linked brand size matching.
- [x] **Day 8 — Seed 100+ Real Products:** Curated and seeded 120 Women & Men outfits (60 Women, 60 Men) across Myntra, Amazon India, Flipkart, and Meesho (`backend/data/catalogSeed.js`, `npm run seed`).
- [x] **Day 9 — Server-Side Affiliate Rewriter:** Implemented hostname-safe server-side affiliate URL rewriting (`backend/src/services/affiliateRewriter.js`, `POST /api/affiliate/rewrite`) for Amazon Associates, Cuelinks, Admitad, and Meesho Creator.
- [x] **Day 10 — Team Sync #2 (Data Handover):** Delivered live `/api/catalog`, `/api/size-charts`, and `/api/affiliate/rewrite` payloads in `docs/API_CONTRACT_V1.md` and verified brand size matching.

## Week 3 (Days 11–15) — URL Metadata Extractor & Proxy
- [x] **Day 11 — URL Metadata Parser API:** Built `POST /api/parse-url` (`backend/src/routes/parseUrl.js`, `backend/src/services/metadataExtractor.js`) extracting OpenGraph & JSON-LD `Product` metadata with HTML entity decoding and URL canonicalization.
- [x] **Day 12 — Graceful Slug Fallback:** Built `backend/src/services/slugClassifier.js` for whole-word category/style/color/pattern/gender inference when retailers block requests, returning `confidence`, `source`, `missingFields`, `warnings`, and brand hints, plus migration `002_url_cache_and_parsed_items.sql`.
- [x] **Day 13 — Caching & Rate Limiting:** Added Postgres (`parsed_url_cache`) + MemoryStore TTL caching (`X-Cache: HIT|MISS`, `refresh` override) and 15 req/min IP rate limiting on `/api/parse-url`.
- [x] **Day 14 — Image Proxy & Validation:** Built `GET /api/image-proxy` and `backend/src/utils/ssrfGuard.js` (IPv4/IPv6/IPv4-mapped SSRF DNS + redirect-hop validation, port blocking, SVG blocking, binary magic-bytes check, 5 MB limit).
- [x] **Day 15 — Team Sync #3 (Integration QA):** Added full E2E integration test (`backend/tests/day15_e2e.test.js`) covering Auth, Profiles, Catalog, Brand Sizing, Parse URL, Image Proxy, Affiliate Rewrite, Saved Looks, Clicks, and Stats, and documented Week 3 endpoints in `docs/API_CONTRACT_V1.md`.

## Week 4 (Days 16–20) — AI Virtual Try-On Pipeline
- [x] **Day 16 — Try-On API Evaluation:** Configured multi-provider Virtual Try-On adapters (`mock`, `fashn`, `fal`, `idm_vton`, `replicate`) in `backend/src/services/tryonProvider.js`, env validation in `backend/src/config/env.js`, per-run cost caps (`costPerRunInr <= maxCostInr`), and `GET /api/tryon/providers`.
- [x] **Day 17 — Async Try-On Job Endpoint:** Built migration `003_tryon_jobs_and_cache.sql`, `backend/src/services/storageService.js`, `POST /api/tryon` (`202 Accepted`), `GET /api/tryon/:id` polling, and `GET /api/tryon/assets/:key` with standard-port checks and bounded MIME + magic-byte remote output validation.
- [x] **Day 18 — Base Body Reference Library:** Added 8 studio neutral body references (`female`/`male` × `slender`/`balanced`/`curvy`/`plus`) in `backend/data/bodyReferences.js`, `GET /api/tryon/references`, and hardened `GET /api/tryon/references/:gender/:band/preview`.
- [x] **Day 19 — Result Caching & Quotas:** Added `(gender, bodyBand, slot, canonicalProductUrl)` try-on result caching (`X-Cache: HIT|MISS`, `refresh` bypass, stale/expired fallback) and atomic daily user/anon request + spend quotas (`GET /api/tryon/quota`, `429 QUOTA_EXCEEDED` + `Retry-After`).
- [x] **Day 20 — Team Sync #4 (Load & Latency QA):** Added concurrent burst, atomic quota isolation, error-recovery, and `POST`-scoped 30 req/min rate-limiter QA tests (`backend/tests/day20_qa.test.js`), updated `/api/v1`, `docs/API_CONTRACT_V1.md`, and `backend/README.md`.

## Week 5 (Days 21–25) — Affiliate Approvals & Security
- [x] **Day 21 — Compliance & Legal Pages:** Published versioned Privacy Policy, Terms of Use, and FTC/ASCI Affiliate Disclosure endpoints in JSON and CSP-hardened HTML (`/api/legal/:slug`, `/legal/:slug`) via `backend/data/legalDocuments.js` & `backend/src/routes/legal.js`.
- [x] **Day 22 — Affiliate Network Applications:** Implemented publisher ID readiness checks (`AMAZON_TAG`, `CUELINKS_PID`, `ADMITAD_CODE`, `MEESHO_CREATOR_ID`, `EARNKARO_ID`) with masked secrets and deep-link attribution verification in `backend/src/services/affiliateNetworkAudit.js` (`GET /api/affiliate/networks`, `POST /api/affiliate/verify`).
- [x] **Day 23 — Partner Console Backend:** Added role/key-protected Partner Console analytics (`GET /api/partner/overview`) and formula-safe CSV exports (`GET /api/partner/clicks`) wired to real `affiliate_clicks` and `tryon_jobs` aggregates with multi-scenario payout projections.
- [x] **Day 24 — Security & Input Audit:** Enforced production CORS/secret lock-down (`env.js`), null-byte input rejection & 256 KB payload limits (`app.js`), parameterized SQL verification, standard-port checks on `parseUrl`/`clicks`/`looks`, `alg=none` JWT rejection, and prod DB error masking (`backend/tests/day24_security.test.js`).
- [x] **Day 25 — Team Sync #5 (Beta Freeze):** Locked Week 5 beta endpoints in `/api/v1` (`roadmapDay: 25`), `docs/API_CONTRACT_V1.md`, and `backend/README.md`, and verified end-to-end beta freeze integration QA (`backend/tests/day25_beta_freeze.test.js`).

## Week 6 (Days 26–30) — Deployment, Monitoring & Launch
- [x] **Day 26 — Bug-Bash Fixes:** Resolved beta edge cases across `slugClassifier` Indian ethnicwear, `parse-url` USD currency nulling & unsafe redirect handling, `sizeEngine` relaxed/oversized step-down alternates, `tryon` BMI validation & bounded in-flight tracking, and constant-time login timing (`backend/tests/day26_bugbash.test.js`).
- [x] **Day 27 — Monitoring & Backups:** Built Sentry error reporting, `X-Response-Time` latency percentiles & threshold alerts (`backend/src/services/monitoring.js`), `/api/health/ready`, `/api/partner/metrics`, and compressed SHA-256 DB backup + retention pruning (`backend/src/db/backup.js`, `npm run backup`).
- [x] **Day 28 — CDN & Asset Headers:** Extracted `sendCachedAsset` & `buildCdnAssetUrl` (`backend/src/utils/cdnHeaders.js`) adding immutable cache directives, `ETag`/`304`, and `Cross-Origin-Resource-Policy: cross-origin` across `/api/tryon/assets/:key`, `/api/image-proxy`, `/references/:gender/:band/preview`, `/api/catalog`, and `/api/size-charts`.
- [x] **Day 29 — Production Deployment:** Added non-root `backend/Dockerfile`, `render.yaml`, `railway.json`, `docs/DEPLOYMENT.md`, `10s` graceful shutdown timers in `server.js`, and `npm run preflight` (`backend/src/services/preflight.js`).
- [x] **Day 30 — Launch Day Verification:** Added automated `runLaunchVerification` (`npm run verify:launch`, `backend/tests/day30_launch.test.js`), locked `roadmapDay: 30` (`v1-launch-ready`), and scoped v1.1 enhancements (OAuth/magic-link login, live VTON provider webhooks, multi-currency pricing, scheduled automated backup cron).

## Week 7 (Days 31–35) — Backend v1.1 Enhancements
- [x] **Day 31 — AI Color Combination & Style Advisor:** Built HSL + WCAG luminance + skin-tone harmony engine (`backend/src/services/colorAdvisor.js`) and `/api/advisor/palettes` + `POST /api/advisor/colors` (`backend/src/routes/advisor.js`) returning affiliate-rewritten catalog pairings.
- [x] **Day 32 — Live VTON Provider Webhooks:** Added migration `004_v1_1_webhooks.sql`, constant-time raw-body HMAC-SHA256 webhook verification (`POST /api/tryon/webhook/:provider`), SSRF-safe output persistence, idempotent replay/concurrency protection, and automatic quota refunds on upstream failure.
- [x] **Day 33 — Multi-Currency FX Pricing:** Built `backend/src/services/currencyService.js`, `GET /api/currencies`, `GET /api/currencies/convert`, optional `?currency=` display pricing on catalog items, and opt-in FX conversion (`convertCurrency`, `targetCurrency`) on `POST /api/parse-url`.
- [x] **Day 34 — Scheduled Backups & Archive Verifier:** Added `verifyBackupArchive` (constant-time SHA-256 + gunzip + table-count validation), `createBackupScheduler` with overlap guard and clean shutdown in `server.js`, and Partner backup endpoints (`GET /api/partner/backups`, `POST /api/partner/backups/run`).
- [x] **Day 35 — v1.1 QA, Security Audit & Release:** Upgraded service index to `v1.1.0` (`roadmapDay: 35`, `v1.1-ready`), verified full v1.1 E2E flows & security isolation (`backend/tests/day35_v1_1_qa.test.js`), and finalized documentation.
