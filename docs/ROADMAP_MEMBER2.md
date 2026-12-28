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
- [ ] **Day 16 — Try-On API Evaluation:** Set up Virtual Try-On provider (FASHN / IDM-VTON / Replicate / fal.ai), API keys, and per-request cost caps.
- [ ] **Day 17 — Async Try-On Job Endpoint:** Build `POST /api/tryon` + `GET /api/tryon/:id` polling and upload generated try-on images to object storage.
- [ ] **Day 18 — Base Body Reference Library:** Prepare clean neutral studio body reference images per gender & build band (slender, balanced, curvy, plus).
- [ ] **Day 19 — Result Caching & Quotas:** Cache try-on outputs by `(bodyBand, productUrl)` and enforce daily user quotas to control GPU/API spend.
- [ ] **Day 20 — Team Sync #4 (Load & Latency QA):** Test AI Try-On end-to-end latency, error recovery, and caching with Member 1.

## Week 5 (Days 21–25) — Affiliate Approvals & Security
- [ ] **Day 21 — Compliance & Legal Pages:** Publish Privacy Policy, Terms of Use, and clear Affiliate Disclosure pages required for partner network review.
- [ ] **Day 22 — Affiliate Network Applications:** Apply/verify publisher IDs on Amazon Associates India, Cuelinks, Admitad, and EarnKaro/Meesho Creator.
- [ ] **Day 23 — Partner Console Backend:** Wire Partner Console stats to real DB click logs and conversion-rate projections.
- [ ] **Day 24 — Security & Input Audit:** Audit all endpoints for SQL/NoSQL injection, XSS, SSRF, secret exposure, and CORS lock-down.
- [ ] **Day 25 — Team Sync #5 (Beta Freeze):** Code freeze for v1 beta; run full bug-bash #1 with Member 1 and triage all P0/P1 issues.

## Week 6 (Days 26–30) — Deployment, Monitoring & Launch
- [ ] **Day 26 — Bug-Bash Fixes:** Fix backend, metadata-parser, and try-on edge cases reported during beta testing.
- [ ] **Day 27 — Monitoring & Backups:** Add Sentry error tracking, uptime checks, API latency alerts, and automated DB backups.
- [ ] **Day 28 — CDN & Asset Headers:** Configure CDN caching for generated try-on images and catalog thumbnails.
- [ ] **Day 29 — Production Deployment:** Deploy backend API to production (Railway/Render/Fly/Supabase), configure custom domain & SSL.
- [ ] **Day 30 — Launch Day Verification:** Monitor live logs, confirm affiliate tag attribution on real test clicks, and plan v1.1.
