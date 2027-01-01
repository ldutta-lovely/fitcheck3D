# Day 8 — Studio Lighting and Skin Polish

## Studio lighting

The key sits lower and nearer the front to soften the overhead shadows. A stronger fill and brighter room reflections lift the shadowed side, and the rim separates the avatar from the studio backdrop. The slight exposure reduction preserves highlight detail.

The floor sits slightly below the podium top so the two surfaces render without striped overlap in low-angle views.

| Setting | Previous | Tuned |
| --- | ---: | ---: |
| ACES exposure | 0.95 | 0.94 |
| RoomEnvironment intensity | 0.34 | 0.46 |
| Hemisphere intensity | 0.80 | 0.72 |
| Key intensity | 1.30 | 1.15 |
| Fill intensity | 0.78 | 0.94 |
| Rim intensity | 0.55 | 0.60 |

## Skin finish

The selected swatch supplies the skin color and sheen tint. The built-in GLBs and procedural fallback now share a roughness of 0.70, sheen of 0.06, sheen roughness of 0.93, and specular intensity of 0.85. Metalness and clearcoat remain zero. This gives every tone the same finish while keeping the existing color palette. The procedural torso retains its anatomical bump map.

| Tone | Base color |
| --- | --- |
| Fair | `#e3c1a9` |
| Light Warm | `#dfb997` |
| Wheatish | `#c89b74` |
| Medium Tan | `#ad7d55` |
| Deep Brown | `#835838` |
| Rich Dark | `#5d3b26` |

## Verification

The Chrome audit uses the production build and the six controls in the Body Profile panel. It confirms each built-in GLB is active, selects every tone, and captures all 12 avatar-and-tone combinations in Fit Close. It also captures Side views for Fair and Rich Dark on both avatars. Captures are written to `reports/browser-audit/skin-tones/`.

The final review found six distinct tones on each avatar in the expected brightness order. The Rich Dark neck shadows were brighter than the baseline on both avatars, and the striped podium overlap disappeared from the side views.

Run with Node 24 and Google Chrome installed.

```sh
npm run build
node scripts/browser-audit/skin-tones.mjs
npm test -- src/three/skinMaterial.test.js src/three/headAttachments.test.js
```

The material tests verify that the six colors stay distinct and use the same finish. The head attachment tests verify that skin tone changes preserve the separate hair, brow and eye materials.

The review uses two built-in avatars in Chrome. Color appearance varies with the display and lighting, and the studio has no photometric calibration. The existing Three.js chunk size warning and garment clipping are tracked separately.
