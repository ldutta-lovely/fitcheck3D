# Day 10 avatar and garment stress test

## Coverage

The geometry audit loads both production GLBs and runs 30 balanced-shape profiles on each. It crosses 122, 140, 160, 178 and 198 cm with 35, 55, 75, 100, 125 and 150 kg. Every run applies the native morphs and runtime calibration, measures the deformed avatar, builds the default outfit, and counts intersecting triangle pairs. The female avatar also runs the generic catalog midi dress at each profile. Chrome exercises both ends of the height and weight sliders on both avatars and captures each of the eight corner profiles from the front, side and back.

All 60 avatars reached the requested height within test tolerance and produced finite garment geometry. Circumference calibration reached its target tolerance for 44 profiles and improved but remained outside tolerance for 16. The audit uses the measured avatar surface for chart and dress comparisons and records the input-derived estimates separately.

## Clipping results

| Test | Day 9 baseline | Day 10 |
| --- | ---: | ---: |
| Female separates intersecting the body | 6,885 | 638 |
| Male separates intersecting the body | 6,242 | 188 |
| Garment layers intersecting each other, both avatars | 874 | 0 |
| Generic midi dress intersecting the body, 30 profiles | 18 | 0 |

Counts are triangle pairs, so a single contact can contribute several pairs. Small or localized body contacts remain in 26 of 60 separates profiles, chiefly around the thighs and upper torso. The two highest residual counts occurred on the female avatar at 122 cm and 125 or 150 kg. The geometry audit enforces zero layer intersections in separates, zero body intersections in the generic midi dress, and caps separates contacts at 650 pairs for the female grid and 200 for the male grid.

The shell now limits offsets against the opposing avatar surface in narrow gaps, such as between the thighs or under an arm. Trouser shells use the connected lower body below the waistband, which excludes detached arm geometry on short profiles. Tops and draped panels read the rendered lower garment to leave clearance around the waistband.

## Brand size chart coverage

The chart fixture pins the backend's seeded body measurement ranges. It uses Anouk tops and Libas bottoms for the female avatar, and Snitch tops and Standard bottoms for the male avatar. The pinned data has no Jack & Jones chart for the default chinos. A profile counts as within capacity if a row can accommodate the required circumferences and those measurements reach the chart's minimum. Actual sizing can vary by item and fabric. [Backend size chart snapshot](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/backend/data/brandSizeCharts.js)

| Chart | Within capacity | Below chart | Above chart |
| --- | ---: | ---: | ---: |
| Anouk top | 10 | 9 | 11 |
| Libas bottom | 7 | 9 | 14 |
| Snitch top | 11 | 7 | 12 |
| Standard bottom | 10 | 7 | 13 |

## Real dress benchmark

The Boden Annet Denim Midi Dress in Mid Vintage (D1621-MDN) publishes finished garment measurements. The audit compares all three selected regular sizes against the measured female avatar chest, waist and hips at all 30 profiles. Fixed dress measurements let the test flag a size that is smaller than the avatar at any of those points. [Boden product measurements](https://global.boden.com/products/women-annet-denim-midi-dress-mid-vintage-d1621mdn)

| Size | Chest (cm) | Waist (cm) | Hip (cm) | Hem circumference (cm) | Front length (cm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 R | 86 | 76 | 110 | 226 | 125 |
| 12 R | 96 | 86 | 120 | 236 | 128 |
| 18 R | 111 | 101 | 135 | 251 | 132.5 |

| Avatar | Regions smaller than the body in 6 R | In 12 R | In 18 R |
| --- | --- | --- | --- |
| 160 cm, 55 kg | Chest | None | None |
| 178 cm, 55 kg | None | None | None |
| 178 cm, 100 kg | Chest, waist, hip | Chest, hip | None |
| 198 cm, 150 kg | Chest, waist, hip | Chest, waist, hip | Chest, hip |

At 122 cm, all three regular lengths would extend below the foot in a straight shoulder-to-floor projection using an approximate shoulder height of 83% of total height. The table measures circumference shortfalls. It does not establish wearing ease, fabric stretch, movement or drape. A physical try-on or a branded 3D simulation would require a sample dress or its graded pattern and fabric properties. The shopper preview uses its existing generic garments and size guidance.

## Reproduce

```sh
npm test -- src/three/day10Stress.audit.test.js src/three/garmentGeometry.audit.test.js
npm run build
node scripts/browser-audit/garments.mjs --stress
```

The geometry audit writes both profile reports to `reports/day10/`. The browser script stores the 24 views under `reports/browser-audit/day10/`.
