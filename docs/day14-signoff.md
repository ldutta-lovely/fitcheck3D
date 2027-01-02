# Day 14 product-link preview

Paste Link submits supported product URLs to `POST /api/parse-url` and displays the returned title, brand, INR price, and thumbnail. The preview distinguishes retailer details from URL estimates. Missing fields remain unavailable, and a failed photo uses a color swatch. Retailer thumbnails load through `/api/image-proxy`. The studio still uses an editable 3D silhouette, color, and pattern. The photo upload continues to work with a shopper’s local file.

If a retailer lookup returns partial data or a URL estimate, **Retry retailer lookup** requests fresh metadata. If the preview service is unavailable, shoppers can choose **Use URL estimate** and continue to the studio. The local estimate omits retailer prices and brands. Editing the URL or submitting another lookup cancels the previous request. When a garment uses the other avatar, the fitting room switches avatars and equips compatible default pieces around the imported item. [Backend preview contract](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/docs/API_CONTRACT_V1.md)

## Verification

The local backend returned a URL estimate for a public Myntra dress after an upstream timeout, and for public AJIO and Meesho shirts after upstream HTTP 403 responses. The site integration therefore leaves retailer price and imagery unavailable for those responses. [Myntra dress](https://www.myntra.com/dresses/libas/libas-cotton-fit--flare-midi-dress/32617917/buy) · [AJIO shirt](https://www.ajio.com/neonomad-men-cotton-regular-fit-shirt/p/702189238_black) · [Meesho shirt](https://www.meesho.com/mens-solid-shirt/p/els5hn)

The deterministic Chrome audit uses the actual backend routes with controlled upstream HTML and raster responses. It checks retailer fields, a successful proxied photo, a failed photo, an unsupported URL, an interrupted lookup, retry and local fallback, an uploaded photo, and try-on on the desktop female avatar and 360 px mobile male avatar. It also checks the generated AJIO purchase link.

## Run locally

Start the backend as in [Day 11](day11-signoff.md). For a same-origin deployment, include `/api/parse-url` and `/api/image-proxy` in the routes forwarded to the backend. Separate-origin builds use the existing `VITE_CATALOG_API_ORIGIN` with the frontend origin allowed in backend CORS.

```powershell
npm test -- src/utils/productPreview.test.js src/utils/affiliate.test.js src/utils/cloudSync.test.js
npm run build
$env:FITCHECK_BACKEND_DIR = 'D:\path\to\back-end\backend'
node scripts/browser-audit/paste-link.mjs
```
