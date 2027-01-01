# Day 6 — Avatar Geometry and Calibration Sign-off

## Current export verification

The Day 6 milestone adds bust, waist, hip and belly shape keys to both built-in avatars. The shipped `female.glb` and `male.glb` already include all four keys alongside `Weight_Heavy`, `Skinny_Slim` and `Muscle_Defined`. The current exports retain the existing native garments and head attachments.

The studio turns height, weight, body shape and optional manual measurements into body metrics. It applies the exported morphs and additional anatomical deformation to the body and linked garment, normalizes the avatar to the selected height and calibrates the built-in body against the target circumferences. The Body Profile panel displays the measured mesh circumferences and their difference from those targets.

`npm test -- src/three/avatarMorphTargets.audit.test.js` uses Node 24 and the existing Three.js loader to verify the following.

- All seven shape keys contain finite, nonzero vertex deltas on the body and native garment in both shipped assets.
- Over 90% of the body displacement for each regional key falls in its expected height band.
- At the same height, the tested increases from 49 to 92 kg increase the mesh chest, waist and hip circumferences and change the native garment geometry. The source model stays available for fresh profile changes.

Production builds omit the temporary body-configuration and calibration diagnostics. Local development retains the calibration summary for the existing browser audit.

The geometry checks establish that both avatars respond to the controls. Physical fit for a real dress and its size run still requires garment measurements and a separate try-on comparison.

## Original implementation and sign-off

## Implementation completed

- Native MPFB2 V3 male and female avatar integration.
- Localized anatomical body deformation.
- Geometric chest, waist and hip circumference measurement.
- Iterative runtime body calibration.
- Shared body and garment deformation.
- Native garment visibility and catalog outfit integration.
- Automatic camera framing.
- Custom measurement controls and geometric accuracy display.
- Comparison avatar calibration.
- Experimental garment geometry research and diagnostics.

## Validation results

| Validation | Result |
|---|---|
| ESLint | PASS |
| Production build | PASS |
| Initial full regression | 549 passed, 2 failed |
| Circumference baseline correction | Completed |
| Final targeted regression | 16 passed, 0 failed |
| Git whitespace validation | PASS |
| Automated camera audit | PASS |
| Comparison mode | PASS |
| Mobile panel opening | PASS |
| Production dependency audit | 0 known vulnerabilities |

The initial regression failures were caused by outdated
uncalibrated circumference baselines following intentional
V8.4 deformation changes.

The reference values were updated without relaxing the
original 0.2 cm assertion tolerance.

All previously failing tests subsequently passed.

The complete regression suite was not rerun after this
test-only baseline correction.

## Known limitations

- Geometric measurements are estimates derived from mesh
  cross-sections, not verified physical body measurements.
- Anatomical visual quality requires further acceptance.
- Mobile scrolling and custom measurement UI updates have
  not been explicitly confirmed.
- Experimental garment geometry remains unsuitable for
  production integration due to residual intersections.
- Experimental garment modules remain isolated from the
  active rendering pipeline.
- Two high-severity development dependency audit findings
  remain in the jsdom/parse5 dependency tree.
- A forced breaking dependency upgrade was avoided.
- Three.js exceeds the recommended 500 kB chunk size.
- Avatar asset licensing requires confirmation.
- Live backend integration is outside this sign-off.

See day06-v83-garment-assessment.md for experimental
garment geometry results and limitations.

## Release status

Implementation and targeted regression completed.

Release remains subject to explicit approval and
acceptance of the documented limitations.

Target branch: front-end

Do not merge into main.
