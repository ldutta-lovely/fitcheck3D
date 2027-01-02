# Day 15 frontend and backend integration

The browser audit runs the production frontend against the Express backend used for the [Day 15 API test](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/backend/tests/day15_e2e.test.js). GitHub Actions runs both tests against the backend commit `a93103381d106c1e79e73ed0156786f096f25c1f`.

| Flow | Coverage |
| --- | --- |
| Catalog | All 120 seeded cards across six pages, split evenly between the two avatars and distributed across Myntra, Amazon India, Flipkart, and Meesho. Store and category filters, search, size estimates, try-on, and purchase links were checked. |
| Pasted link | A Myntra palazzo and an AJIO chino preview used the real parse and image-proxy routes with controlled retailer responses. Both supplied a title, brand, INR price, and image before try-on. The separate pasted-link audit covers retailer and image failures. |
| Brand sizing | Chrome checked the Anouk and Snitch tops and the Libas and Snitch bottoms against the backend matcher using synthetic measurements. The Anouk and Snitch tops moved from M to L with Relaxed and Oversized fit, respectively. The browser's public catalog, chart, and preview requests kept body measurements local. |
| Saved looks | The desktop session saved a catalog top and imported palazzo with a custom color and fit preference. A separate mobile session restored the mixed look, then saved a male catalog tee and imported chinos. The desktop session restored the second look and verified its deletion propagated to mobile. |

Opening a saved catalog item on another device previously rebuilt its purchase link with that browser's affiliate settings. The fitting room now reloads the purchase link and chart metadata from the catalog when the product identity matches the snapshot. Saved color, silhouette, and price are preserved. While the catalog details load or are unavailable, the original retailer link remains available.

The test uses the backend’s in-memory store and controlled retailer responses. Hosted storage and retailer availability are outside this sign-off.

## Reproduce

Install dependencies in both checkouts and use Node 24 and Chrome. From the backend directory, run `node --test tests/day15_e2e.test.js`. From the frontend root, run:

```powershell
npm run build
$env:FITCHECK_BACKEND_DIR = 'D:\path\to\back-end\backend'
node scripts/browser-audit/integration.mjs
node scripts/browser-audit/paste-link.mjs
```
