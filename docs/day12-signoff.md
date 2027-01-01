# Day 12 brand sizing

The fitting room fetches the backend's public chart rows for the active avatar. A catalog product uses its configured chart brand when one is supplied. Other items use their brand name. If there is no chart for that brand and garment category, the fitting room uses the backend's Standard chart. If the endpoint is unavailable or has no usable chart, it shows a generic size estimate.

The Outfit panel identifies the chart, highlights the suggested size in the table, and links to the size guide when the backend supplies one. Catalog cards and the fitting-room size badge use the same calculation. It uses the body profile measurements, including any manual overrides. The chart rows describe body circumference ranges and do not include finished garment dimensions or lengths.

The frontend mirrors the backend matcher's fit and style offsets, including chest adjustments for kurtas, blazers, and oversized tees, and the waist adjustment for palazzos. The public chart endpoint receives only the selected avatar gender. The fitting room shows no matching size when the chart cannot cover the measurements or selected fit preference. It offers an alternate only when that size also meets the adjusted thresholds. [Backend chart endpoint](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/backend/src/routes/sizeCharts.js) · [Backend fit rules](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/backend/src/services/sizeEngine.js)

## Verification

| Avatar and garment | Regular fit | Different fit preference or fallback |
| --- | --- | --- |
| Female avatar, Anouk kurta, 95 cm bust and 79 cm waist | M | L with Relaxed fit |
| Female avatar, Libas palazzo, 79 cm waist and 100 cm hip | 30 (M) | Libas chart |
| Male avatar, Snitch tee, 103 cm chest and 85 cm waist | M | L with Oversized fit |
| Male avatar, Jack & Jones chinos, 85 cm waist and 100 cm hip | 32 | Standard chart |

Chrome on desktop and at 390 px compared those primary sizes against the backend matcher using synthetic profiles. It also verified an H&M catalog dress, a manual measurement edit that exceeded the Anouk chart, keyboard navigation through the chart in the mobile drawer, and a generic estimate after an API failure. This run used the seeded local backend.

Run the backend locally as in [Day 11](day11-signoff.md). For a same-origin deployment, proxy both `/api/catalog` and `/api/size-charts` to the backend. For a separate backend origin, use the existing `VITE_CATALOG_API_ORIGIN` and allow the frontend origin in the backend CORS configuration.

```sh
npm test -- src/utils/bodyMath.test.js src/utils/catalogApi.test.js src/three/garmentGeometry.audit.test.js
npm run build
node scripts/browser-audit/sizing.mjs
```

Chrome captures are saved in `reports/browser-audit/day12/`.
