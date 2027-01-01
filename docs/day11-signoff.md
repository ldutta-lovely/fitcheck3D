# Day 11 live catalog

The Catalog view reads `GET /api/catalog` and sends the selected avatar, store, garment category, search term and page to the server. Search waits 300 ms after the last edit, cancels obsolete requests and resets pagination. Product skeletons show while a request is pending. An empty response offers to clear active filters, while a failed request offers to retry the same page. Loading and result counts are announced to screen readers.

The adapter maps the backend's INR prices, product URLs and optional images into the existing 3D studio item shape. The catalog and studio use the purchase link returned by the backend for API products. Try-on equips a procedural silhouette from the product metadata and uses the studio's existing size estimates. Shared studio links can restore a live product by its catalog ID.

## Run with the backend

Start the `back-end` branch with `npm start` from `backend/`. For local testing, set `STORAGE_MODE=memory` in the backend process to load the seeded catalog. The frontend's Vite server and preview proxy `/api/catalog` to `http://127.0.0.1:4000` by default. Set `FITCHECK_CATALOG_PROXY_TARGET` in the Vite process environment to use a different local port.

For deployment, route `/api/catalog` and its detail paths to the backend on the frontend origin, or set `VITE_CATALOG_API_ORIGIN` at frontend build time to the deployed backend's HTTPS origin. For separate origins, set the backend's `CORS_ORIGIN` to include the deployed frontend. Only public catalog query fields are sent. Body measurements stay in the studio.

The integration was tested against the pinned backend's in-memory seed of 120 entries. The backend guide's planned API hostname did not resolve during verification. Production availability, live retailer inventory and retailer links were outside the local verification. [Backend catalog route](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/backend/src/routes/catalog.js) · [Backend deployment guide](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/docs/DEPLOYMENT.md)

## Verification

Chrome checked the women's catalog at 1,360 px and the men's catalog at 390 px. Both showed 60 items in three pages. The audit exercised pagination, combined filters, debounced search, empty results and try-on. It delayed and failed the first women's request to verify the skeleton and retry, then reloaded a shared dress link. The two try-ons used a catalog midi dress on the female avatar and chino trousers on the male avatar. Both used the built-in GLB and the studio preserved the corresponding purchase link.

```sh
npm test -- src/utils/catalogApi.test.js src/mocks/day05BackendApi.test.js src/utils/affiliate.test.js
npm run build
node scripts/browser-audit/catalog.mjs
```

The browser audit expects the local backend to be running. Screenshots are stored under `reports/browser-audit/day11/`.
