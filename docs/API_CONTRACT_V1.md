# FitCheck 3D — API Contract v1 (Team Sync #1 — Day 5)

Locked JSON contract between **Member 1 (`front-end`)** and **Member 2 (`back-end`)**.

## Base URL & CORS Rules
- **Local Backend:** `http://localhost:4000`
- **Allowed Origins:** Configured via `CORS_ORIGIN` (default: `http://localhost:5173`)
- **Allowed Methods:** `GET, POST, PUT, DELETE, OPTIONS`
- **Allowed Headers:** `Content-Type, Authorization`
- **Credentials:** `true`

## Authentication Header
Protected endpoints require a Bearer JWT returned by `/api/auth/register` or `/api/auth/login`:
```http
Authorization: Bearer <token>
```

## Standard Error Envelope
All non-2xx responses return JSON:
```json
{
  "error": "Human-readable message",
  "code": "VALIDATION_ERROR",
  "details": ["optional array of field validation messages"]
}
```
Common codes: `VALIDATION_ERROR` (`400`), `INVALID_JSON` (`400`), `INVALID_ID` (`400`), `UNAUTHORIZED` (`401`), `INVALID_TOKEN` (`401`), `INVALID_CREDENTIALS` (`401`), `NOT_FOUND` (`404`), `EMAIL_EXISTS` (`409`), `RATE_LIMITED` (`429`), `INTERNAL_ERROR` (`500`).

---

## 1. Health & Discovery
- `GET /api/health` → `200 OK`
  ```json
  {
    "status": "ok",
    "service": "fitcheck-3d-backend",
    "environment": "development",
    "storageMode": "postgres",
    "uptimeSeconds": 12,
    "timestamp": "2026-12-28T11:00:00.000Z",
    "database": { "ok": true, "status": "connected", "latencyMs": 3 }
  }
  ```
- `GET /api/v1` → `200 OK` (returns live & planned endpoint directory).

## 2. Authentication
- `POST /api/auth/register`
  - **Body:** `{ "name": "Aarav", "email": "aarav@example.com", "password": "password123" }`
  - **Response (`201`):** `{ "token": "...", "expiresIn": 604800, "user": { "id", "email", "name", "role", "createdAt" } }`
- `POST /api/auth/login`
  - **Body:** `{ "email": "aarav@example.com", "password": "password123" }`
  - **Response (`200`):** `{ "token": "...", "expiresIn": 604800, "user": { ... } }`
- `GET /api/auth/me` *(Auth required)*
  - **Response (`200`):** `{ "user": { ... } }`

## 3. Body Profiles (`/api/profiles`, Auth required)
Shared field bounds (matching frontend `src/types/schema.js` & `src/utils/bodyMath.js`):
- `gender`: `'female' | 'male'`
- `heightCm`: integer `122..198`
- `weightKg`: number `35..150`
- `shape`: female (`slim | balanced | pear | athletic | apple`), male (`slim | balanced | athletic | broad | apple`)
- `skinToneId`: string (e.g. `'wheatish'`)
- `fitPref`: `'snug' | 'regular' | 'relaxed' | 'oversized'`
- `customMeasurements`: `null` or `{ chest?: 66..150, waist?: 50..145, hip?: 72..160 }`

Endpoints:
- `GET /api/profiles` → `{ "profiles": [ ... ] }`
- `POST /api/profiles` → `201` `{ "profile": { ... } }`
- `GET /api/profiles/:id` → `200` `{ "profile": { ... } }`
- `PUT /api/profiles/:id` → `200` `{ "profile": { ... } }` *(partial updates supported; `isDefault: true` unsets prior default)*
- `DELETE /api/profiles/:id` → `200` `{ "deleted": true, "id": "..." }`

## 4. Saved Looks (`/api/looks`, Auth required)
Additional fields:
- `name`: string (`1..120`)
- `swatch`: hex color (e.g. `'#8f3d2e'`)
- `activeOutfitMode`: `'separates' | 'dress'`
- `profileId`: `UUID | null` (must belong to authenticated user)
- `topItem`, `bottomItem`, `dressItem`: `null` or garment snapshot `{ id, title, brand, platform, slot, style, color, pattern, price, url }`

Endpoints:
- `GET /api/looks?limit=50&offset=0` → `{ "looks": [ ... ], "total": 2, "limit": 50, "offset": 0 }`
- `POST /api/looks` → `201` `{ "look": { ... } }`
- `GET /api/looks/:id` → `200` `{ "look": { ... } }`
- `PUT /api/looks/:id` → `200` `{ "look": { ... } }`
- `DELETE /api/looks/:id` → `200` `{ "deleted": true, "id": "..." }`

## 5. Affiliate Click Tracking & Stats
- `POST /api/clicks` *(Optional auth — associates `userId` when Bearer token is present)*
  - **Body:**
    ```json
    {
      "title": "Jaipur Block-Print Cotton Kurta",
      "platform": "myntra",
      "priceInr": 899,
      "commissionRate": 8.5,
      "recommendedSize": "M",
      "targetUrl": "https://linksredirect.com/?pid=FITCHECK_PID&url=...",
      "itemRef": "w-kurta-1"
    }
    ```
  - **Response (`201`):** `{ "click": { "id", "subId", "estCommissionInr", "createdAt", ... } }`
- `GET /api/stats?days=30&limit=20&platform=myntra`
  - **Response (`200`):**
    ```json
    {
      "windowDays": 30,
      "platformFilter": null,
      "totalClicks": 12,
      "totalGrossInr": 11480,
      "estTotalCommissionInr": 942.5,
      "projected10kClicksInr": 30613,
      "byPlatform": [
        { "platform": "myntra", "clicks": 6, "grossInr": 6200, "estCommissionInr": 527 }
      ],
      "recentClicks": [ ... ]
    }
    ```

---

## 6. Brand Size Charts & Matching (Week 2 — Day 6 & Day 10)
- `GET /api/size-charts?brand=Zara&gender=female&slot=top`
  - **Response (`200`):** `{ "brands": ["Zara"], "count": 5, "rows": [ { "id", "brand", "gender", "slot", "sizeLabel", "chestMinCm", "chestMaxCm", "waistMinCm", "waistMaxCm", "hipMinCm", "hipMaxCm", "sourceUrl" } ] }`
- `POST /api/size-charts/match`
  - **Body:** `{ "brand": "Zara", "gender": "female", "slot": "top", "chestCm": 90, "waistCm": 72, "hipCm": 98, "fitPref": "regular", "style": "shirt" }`
  - **Response (`200`):** `{ "requestedBrand": "Zara", "usedFallback": false, "match": { "brand": "Zara", "size": "M", "alternateSize": "L", "confidence": 90, "bars": { "chest": { "score", "label" }, "waist": { ... }, "hip": { ... } } } }`

## 7. Catalog API (Week 2 — Days 7–8)
- `GET /api/catalog?gender=female&platform=myntra&slot=top&q=kurta&minPrice=400&maxPrice=2000&sort=price_asc&page=1&limit=24&includeSizeCharts=false&chestCm=92&waistCm=75&hipCm=100&fitPref=regular`
  - **Response (`200`):** `{ "items": [ { "id", "externalId", "title", "brand", "platform", "gender", "slot", "style", "color", "pattern", "priceInr", "mrpInr", "discountPct", "rating", "commissionRate", "estCommissionInr", "fabric", "productUrl", "affiliateUrl", "affiliateMethod", "sizeChartBrand", "sizeMatch?", "sizeChart?" } ], "pagination": { "total", "page", "limit", "totalPages" } }`
- `GET /api/catalog/:id` *(accepts UUID or `externalId`)*
  - **Response (`200`):** `{ "item": { ..., "affiliateUrl", "sizeChart": [ ... ] } }`

## 8. Server-Side Affiliate Rewriter (Week 2 — Day 9)
- `POST /api/affiliate/rewrite`
  - **Single Body:** `{ "url": "https://www.amazon.in/dp/B09EXAMPLE", "preferAppDeepLink": true }`
  - **Batch Body:** `{ "urls": ["https://www.myntra.com/...", "https://www.flipkart.com/..."] }` *(1–50 URLs)*
  - **Response (`200`):** `{ "originalUrl", "ok": true, "platform", "affiliateUrl", "method", "commissionRate", "appReady" }` (or `{ "results": [ ... ] }` for batch).

---

## 9. URL Metadata Parser & Safe Image Proxy (Week 3 — Days 11–15)
- `POST /api/parse-url` *(15 req/min IP rate limit, SSRF DNS & redirect guard, TTL cached)*
  - **Body:** `{ "url": "https://www.myntra.com/kurtas/anouk/1234/buy", "fallbackGender": "female", "refresh": false }`
  - **Response (`200`):**
    ```json
    {
      "item": { "id", "title", "brand", "platform", "gender", "slot", "style", "color", "pattern", "price", "currency": "INR", "commissionRate", "url", "thumbnailUrl", "isCustom": true },
      "source": "live_metadata | hybrid | slug_fallback",
      "confidence": "high | medium | low",
      "confidenceScore": 90,
      "inferredFields": ["slot", "style", "color"],
      "missingFields": [],
      "warnings": [],
      "hints": { "brand": "Anouk" },
      "cached": false
    }
    ```
  - **Headers:** `X-Cache: HIT | MISS`
  - **Errors:** `422 UNSUPPORTED_RETAILER`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`
- `GET /api/image-proxy?url=<encoded_https_image_url>`
  - Validates remote DNS + up to 3 redirect hops against loopback/private/link-local/CGNAT/metadata IPv4 & IPv6 ranges and non-standard ports.
  - Allows only JPEG/PNG/WebP/AVIF/GIF (verified via `Content-Type` AND binary magic bytes; blocks `image/svg+xml` with `415 UNSUPPORTED_MEDIA_TYPE`), max 5 MB (`413 PAYLOAD_TOO_LARGE`).
  - Sets `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, `Cache-Control: public, max-age=86400`.

---

## 10. AI Virtual Try-On Pipeline (Days 16–20)
- `GET /api/tryon/providers` — Returns `{ provider, configured, ready, estimatedCostInr, maxCostInr, withinCap }` without leaking `TRYON_API_KEY`.
- `GET /api/tryon/references?gender=&bodyBand=` — Lists the 8 neutral studio base body references (`female`/`male` × `slender`/`balanced`/`curvy`/`plus`) with measurements, BMI bands, `previewUrl`, `cdnUrl`, and `modelImageUrl`.
- `GET /api/tryon/references/:gender/:band/preview` — Serves deterministic SVG studio silhouettes (`X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, `Cross-Origin-Resource-Policy: cross-origin`).
- `GET /api/tryon/quota` *(optional Bearer JWT)* — Returns `{ usageKey, limit, used, remaining, spendInr, dailySpendCapInr, usageDate }` with `Cache-Control: no-store`.
- `POST /api/tryon` *(optional Bearer JWT, 30 req/min IP limit)*
  - **Body:** `{ gender: 'female'|'male', bodyBand?: 'slender'|'balanced'|'curvy'|'plus', bmi?: number, slot?: 'top'|'bottom'|'dress', productUrl: string, garmentImageUrl?: string, title?: string, style?: string, color?: string, refresh?: boolean }`
  - **Security:** Enforces standard HTTP/HTTPS ports (`80`/`443`) + SSRF protection on URLs and validates downloaded remote VTON images (allowlist JPEG/PNG/WebP/AVIF, binary magic bytes, max 8 MB).
  - **Cache HIT (`200 OK`, `X-Cache: HIT`):** Serves warm `(gender, bodyBand, slot, canonicalProductUrl, garmentImageUrl, color, style)` renders immediately (`costInr: 0`, `cached: true`) without consuming daily quota unless `refresh: true`; coalesces concurrent duplicate uncached requests for the same user/anon session (`deduplicated: true`).
  - **Cache MISS (`202 Accepted`, `X-Cache: MISS`):** Atomically checks per-user/anon quota and global daily spend cap (`refunded` if upstream provider fails), and queues async background generation returning `{ cached: false, quota, job, pollUrl }`.
  - **Errors:** `422 VALIDATION_ERROR`, `422 COST_CAP_EXCEEDED`, `429 QUOTA_EXCEEDED` (with `Retry-After` header), `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.
- `GET /api/tryon/:id` *(optional Bearer JWT)* — Polls async try-on job status (`queued` -> `processing` -> `completed` | `failed`); enforces owner isolation (`404 NOT_FOUND` for jobs owned by another user).
- `GET /api/tryon/assets/:key` — Serves generated raster/SVG try-on output safely (`nosniff`, key allowlist blocking path traversal).

---

## 11. Compliance, Network Readiness & Partner Console (Week 5 — Days 21–25)
- `GET /api/legal` — Lists versioned Privacy Policy, Terms of Use, and FTC/ASCI Affiliate Disclosure metadata + API/HTML links (`Cache-Control: public, max-age=3600`).
- `GET /api/legal/:slug` *(slugs: `privacy` | `terms` | `affiliate-disclosure`)* — Returns JSON (`?format=json`, default) or CSP-hardened HTML (`?format=html`).
- `GET /legal/:slug` — Crawler-friendly public legal endpoints defaulting to sanitized HTML (`Vary: Accept`, `X-Frame-Options: DENY`).
- `GET /api/affiliate/networks` — Audits `AMAZON_TAG`, `CUELINKS_PID`, `ADMITAD_CODE`, `MEESHO_CREATOR_ID`, and `EARNKARO_ID` readiness with masked IDs (`placeholder` vs `ready` vs `invalid`), attribution verification, and compliance checklist.
- `POST /api/affiliate/verify` — Validates standard-port retailer URLs, runs `rewriteAffiliateUrl`, and verifies attribution query/path integrity (`400 VALIDATION_ERROR` on SSRF/port/param errors).
- `GET /api/partner/overview?days=30&conversionRate=4&approvalRate=85&platform=` *(Requires Bearer JWT with role `partner`|`admin` or constant-time `X-Partner-Key`)* — Returns live DB click aggregates, conservative/selected/optimistic payout projections, daily UTC series, top items, size-breakdown metrics, try-on funnel metrics, and masked network readiness.
- `GET /api/partner/clicks?days=30&platform=&limit=50&offset=0&format=json|csv` *(Partner/Admin auth required)* — Returns paginated click logs or formula-injection-sanitized CSV exports (`Content-Type: text/csv; charset=utf-8`, `X-Content-Type-Options: nosniff`, `X-Total-Count`).

---

## 12. Monitoring, Readiness & CDN Caching (Week 6 — Days 26–30)
- `GET /api/health` — Includes monitoring summary (`sentryConfigured`, `alertLatencyThresholdMs`, `p95LatencyMs`, `errors5xx`) and masks raw DB error details in `production`.
- `GET /api/health/ready` — Readiness probe returning `200 { ready: true }` when store/DB is healthy or `503 { ready: false }` when disconnected.
- `GET /api/partner/metrics` *(Partner/Admin auth required)* — Returns live latency percentiles (`p50`, `p95`, `max`), 4xx/5xx/slow-request counts, Sentry/webhook readiness, and recent sanitized alerts (`Cache-Control: no-store`).
- **CDN Headers (`sendCachedAsset`):**
  - `/api/tryon/assets/:key` sets `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000, immutable`, `ETag` (`304` on `If-None-Match`), and `Cross-Origin-Resource-Policy: cross-origin`.
  - `/api/image-proxy` & `/api/tryon/references/:gender/:band/preview` set `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`, `ETag`, and `CORP: cross-origin`.

---

## 13. Backend v1.1 Extensions (Week 7 — Days 31–35)
- **AI Color Combination & Style Advisor (`Day 31`):**
  - `GET /api/advisor/palettes` — Returns supported `skinTones`, `occasions`, and curated `palette` swatches (`Cache-Control: public, max-age=3600`).
  - `POST /api/advisor/colors` — Scores harmonious complementary, analogous, split-triadic, and neutral pairings using HSL wheel distance + WCAG contrast + undertone guidance (`baseColor`, `skinToneId`, `gender`, `slot`, `occasion`, `limit`, `includeCatalog`), returning ranked recommendations plus affiliate-rewritten `matchingCatalogItems`.
- **Live VTON Provider Webhooks (`Day 32`):**
  - `POST /api/tryon/webhook/:provider` — Verifies raw-body HMAC-SHA256 signatures (`X-Webhook-Signature` / `X-Tryon-Signature` via `TRYON_WEBHOOK_SECRET`, fail-closed `503` when unset), looks up jobs by `providerJobId` (`migration 004_v1_1_webhooks.sql`), downloads & magic-byte-validates generated outputs safely via SSRF guard, enforces replay/concurrency idempotency, and automatically refunds reserved quota on terminal failure webhooks.
- **Multi-Currency FX Pricing (`Day 33`):**
  - `GET /api/currencies` — Returns supported currencies (`INR`, `USD`, `GBP`, `EUR`, `AED`) and configured `CURRENCY_RATES_JSON` exchange rates.
  - `GET /api/currencies/convert?amount=&from=&to=` — Converts FX amounts accurately across any supported currency pair.
  - `GET /api/catalog?currency=` & `GET /api/catalog/:id?currency=` — Optional non-breaking display price enrichment (`displayCurrency`, `displayPrice`, `displayMrp`, `formattedDisplayPrice`, `exchangeRate`) preserving default INR payloads when omitted.
  - `POST /api/parse-url` — Supports opt-in `convertCurrency: true` and `targetCurrency` while continuing to omit unrequested non-INR currencies by default.
- **Scheduled Automated Backups & Integrity Verification (`Day 34`):**
  - `BACKUP_SCHEDULE_INTERVAL_MS` triggers periodic overlap-guarded gzipped database snapshots in `server.js`, verifying each `.json.gz` archive against its `.sha256` manifest (`crypto.timingSafeEqual`) and per-table row counts.
  - `GET /api/partner/backups` & `POST /api/partner/backups/run` *(Partner/Admin auth required)* — Inspect backup archives + scheduler telemetry (without exposing raw host filesystem paths) and trigger manual verified snapshots safely.
