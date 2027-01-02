# FitCheck 3D — Real-Body Try-On & Affiliate MVP

Interactive 3D try-on web app built with **React + Vite + Tailwind CSS + Three.js**.

## Features Included
- **Parametric 3D Human Body (`src/three/humanGeometry.js`)**: Smooth lofted male & female anatomy that adjusts live for **Height (`4'0"` to `6'6"`)**, **Weight (`35–150 kg`)**, **Body Frame/Shape**, and **Skin Tone**.
- **Automatic BMI & Measurements Estimator (`src/utils/bodyMath.js`)**: Calculates BMI with neutral, appearance-focused framing, estimates Bust/Chest, Waist, Hip, Shoulder, and recommends sizes (`XS`–`3XL`) with fit breakdown bars.
- **Parametric 3D Garments (`src/three/garmentGeometry.js`)**: Clothes (`T-Shirt`, `Oversized Tee`, `Shirt`, `Kurta`, `Hoodie`, `Crop Top`, `Blazer`, `Jeans`, `Trousers`, `Palazzo`, `Skirt`, `Joggers`, `Shorts`, `Midi Dress`, `Anarkali`) sample the body cross-sections directly so outfits fit every size without clipping, with procedural fabric textures & live fit ease (`Snug` / `Regular` / `Relaxed` / `Oversized`).
- **Compare vs. Store Model**: Side-by-side comparison against a translucent typical catalog model so shoppers instantly see height & proportion differences.
- **Affiliate Catalog**: Browse the backend's product feed by retailer and category, with estimated sizes and 3D try-on for the selected avatar.
- **Paste-a-Link Converter**: Detects retailer, parses garment category/color/style from the URL slug, rewrites it into a tracked affiliate deep-link, optionally wraps a product screenshot onto the 3D garment, and puts it directly on your model.
- **Partner Console**: Store your own Amazon Associates tag, Cuelinks PID, Admitad code, and Meesho Creator ID (saved in `localStorage`) and review outbound click & estimated commission logs.

## Quick Start
```bash
cd "e:\fitcheck-3d"
npm run dev
```

*(On Windows PowerShell if `npm` scripts are restricted by execution policy, use `npm.cmd run dev`.)*

For the live catalog and brand size charts, start the backend on port 4000 or configure a deployed API origin. [Catalog setup](docs/day11-signoff.md) · [Brand sizing setup](docs/day12-signoff.md)

Sign in to sync your body profile and saved looks across devices. The fitting room also works with browser storage as a guest. [Account setup and sync behavior](docs/day13-signoff.md)

## Testing and Code Quality

FitCheck3D uses ESLint, Vitest and V8 coverage reporting
to maintain frontend code quality.

| Command | Purpose |
|---|---|
| `npm test` | Run unit and security regression tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run lint` | Perform static code analysis |
| `npm run test:coverage` | Generate coverage reports |
| `npm run build` | Generate the production build |

### Security Controls

- HTTP and HTTPS URL validation
- Embedded URL credential rejection
- Hostname-based shopping platform detection
- Affiliate parameter injection protection
- Custom affiliate destination validation
- Body measurement input validation

See [Day 1 Implementation](docs/day-01-implementation.md)
for implementation details and known limitations.
