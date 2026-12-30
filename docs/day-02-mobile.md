# Day 2 mobile fitting room

The Body and Outfit & Buy panels keep their headings and 44 px close buttons visible while the content scrolls. The compact header also keeps the FitCheck name on one line at 360 px.

## Interaction flow

```text
Vertical touch gesture → panel scroll
Horizontal drag or tap → height or weight → avatar and sizing inputs
Typed measurement → Enter or exit field → validated body measurement
```

Chrome touch emulation reproduced two issues at 360, 390, and 430 px. A vertical swipe starting on the weight track moved the panel and changed 62 kg to 93 kg. Entering `72` digit by digit produced 150 kg because the field clamped each keystroke.

- `src/components/MeasurementSlider.jsx` handles touch direction on phone-sized drawers and retains a native range input for keyboard and desktop interaction.
- `src/components/MeasurementNumberInput.jsx` accepts the complete value before validating weight and fine-tune measurements.
- `src/App.jsx`, `src/components/BodyPanel.jsx`, `src/components/OutfitPanel.jsx`, `src/components/TopBar.jsx`, and `src/index.css` place close controls in the panel headers, constrain scrolling to the panel, and size the main controls for touch.

## Reproduce the checks

Use Node.js 24 and an installed copy of Google Chrome. The audit starts and stops its own Vite server on localhost.

```sh
npm ci
node scripts/browser-audit/mobile-studio.mjs
npm run lint
npm test
npm run build
```

The audit checks Chrome touch swipes at 360 × 568, 390 × 844, and 430 × 932. It checks slider movement and scroll isolation, typed and blank measurements, panel dismissal and reopening, outfit switching, and catalog navigation. It also checks native mouse interaction at 1280 × 800.

If Chrome cannot reach the preview, check that the test process can use localhost. Physical-device and Safari testing remain part of the cross-browser checkpoint.
