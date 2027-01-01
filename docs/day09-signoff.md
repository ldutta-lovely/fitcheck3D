# Day 9 — Garment Geometry and Layering Refinement

## Fitting-room changes

The production shell renderer still uses the fitted avatar's deformed surface for tops and trouser legs. It now clips crew necks along a rounded profile and keeps the V-shaped cut for shirts and blazers. Native-asset sleeve cuts follow the sloping arm so the cuffs wrap across the arm instead of ending in a vertical cut. The lower section of a trouser leg keeps its full width. The side restriction that excludes hands applies near the hips.

Skirts, dresses, and long kurtas use a continuous panel below the waist. The panel samples cross-sections of the calibrated mesh, bridges both legs, and keeps the hip width as it flares toward an even, softly rolled hem. The bodice and panel share the same print projection. A top uses the rendered skirt panel's outer surface for clearance. The tunic panel samples the rendered underlayer around each ring, including the palazzo waistband.

## Verification

| Check | Coverage |
| --- | --- |
| Production Chrome visual audit | Front, side and back views of the female kurta with palazzo, tee with skirt, midi dress and Anarkali, plus the male tee with trousers and shirt with jeans |
| Trouser coverage | No missed lower-leg ray samples across six profiles on both built-in avatars, including the sampled 150 kg profiles |
| Skirt and dress panel topology | One closed horizontal contour just above the hem of the tested skirt, midi dress and Anarkali |
| Panel-to-body intersections | Zero triangle intersections on those three tested lower panels |
| Kurta-to-palazzo overlap | Zero triangle intersections between the tunic panel and trousers in the 160 cm, 62 kg fixture |
| Body calibration | Measurements preserved across the garment geometry audit |

Run the checks with Node 24 and Google Chrome installed.

```sh
npm test -- src/three/garmentClipping.test.js src/three/garmentGeometry.audit.test.js src/three/v3Outfit.test.js src/three/bodyCircumference.test.js
npm run build
node scripts/browser-audit/garments.mjs
```

Chrome captures are stored locally in `reports/browser-audit/garments/`.

## Scope

The six visual configurations cover representative outfits and body shapes. This work uses the app's garment styles and body-derived clearances. The full catalog, all supported body combinations, and physical fit across a real dress's size run still need validation. The Blender garment preview remains opt-in.
