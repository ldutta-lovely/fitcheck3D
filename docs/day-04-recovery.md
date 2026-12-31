# Day 4 fitting-room recovery

The startup screen now offers a reload when the app module fails or startup stalls. A failure loading Catalog, Paste Link, or Partner Console stays in that view, so shoppers can still reach the rest of the app.

```text
Open fitting room → basic avatar + download progress → downloaded avatar
Download error or 30 seconds without progress → basic avatar + Try again
Unavailable or interrupted WebGL → recovery panel → Retry 3D preview
```

- The model loader uses one GET request. It rejects HTTP errors and HTML fallback pages, cancels stalled or superseded downloads, and caches successfully parsed models for the browser session.
- The basic avatar and camera controls stay usable while the detailed avatar downloads. Restarting the 3D preview keeps the current measurements and outfit.
- The browser audit uses the production build and simulated failures. It covers a failed startup and reload, unavailable WebGL, a slow Catalog chunk, failed Catalog and Partner chunks, HTTP and HTML model responses, and recovery after WebGL context loss. Unit tests cover the stall timer and cancellation when switching models or leaving the preview.

## Reproduce the checks

Use Node.js 24 and Google Chrome. The recovery audit starts its own Vite preview server on localhost.

```sh
npm ci
npm run lint
npm test
npm run build
node scripts/browser-audit/resilience-studio.mjs
```

GitHub Actions runs the browser audit against the production build. WebGL failure and recovery were tested with controlled Chrome scenarios. Physical devices and other browsers remain a separate checkpoint.
