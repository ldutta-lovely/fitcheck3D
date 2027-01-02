# Day 16 Photo Try-On controls

The studio can switch between its 3D view and the Photo Try-On panel. The panel loads the backend reference silhouette for the active avatar and BMI range, and lets shoppers select an equipped garment and preview its product photo or a local upload. Uploads stay in the tab. Photo generation is scheduled for Day 17.

The Chrome audit verifies keyboard mode switching, reference loading, garment selection, upload validation, preview removal, and layout at 1360 px and 360 px. It uses the pinned backend and checks that opening the panel sends no generation request.

For same-origin deployment, forward `/api/tryon/references/` to the backend. To reproduce, set `FITCHECK_BACKEND_DIR` to the backend checkout's `backend` directory, run `npm run build`, then run `node scripts/browser-audit/photo-try-on.mjs`.
