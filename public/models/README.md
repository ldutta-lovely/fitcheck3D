# Realistic 3D Base Meshes (`.glb`)

FitCheck 3D automatically loads realistic sculpted human meshes if placed here:

- `female.glb`
- `male.glb`

When missing, the app falls back to the built-in procedural mannequin. You can also test any `.glb` directly from the **Upload .glb** button in the left **Body Profile** panel.

## Licenses for shipped head attachments

The MakeHuman Community lists the following source assets under **CC0 1.0 Universal**. [MakeHuman System Assets catalog](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) · [MakeHuman asset license](https://static.makehumancommunity.org/about/license.html) · [CC0 1.0 Universal legal text](https://creativecommons.org/publicdomain/zero/1.0/legalcode)

| Avatar | Shipped nodes | MakeHuman source | Embedded texture | License |
| --- | --- | --- | --- | --- |
| Female | `FitCheck_Hair` | Hair `bob01` | `bob01_diffuse.png` | CC0-1.0 |
| Male | `FitCheck_Hair` | Hair `short02` | `short02_diffuse.png` | CC0-1.0 |
| Both | `FitCheck_Eyebrows` | Eyebrows `eyebrow001` | `eyebrow001.png` | CC0-1.0 |
| Both | `FitCheck_Eye_L`, `FitCheck_Eye_R` | Eyes `low-poly`, material `brown` | `brown_eye.png` | CC0-1.0 |

The MPFB `.mhclo` and `.mhmat` source headers record the CC0 release and credit Data Collection AB, Joel Palmius, and Jonas Hauquier. FitCheck exported the attachments through Blender with MPFB2 and added avatar morph targets. The head textures embedded in both GLBs matched the corresponding installed MPFB source PNGs byte for byte.

This record covers the listed head assets and their textures. [MakeHuman upstream license and export terms](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md#c-the-license-for-the-bundled-assets)

## Exporting CC0 Bodies from Blender + MPFB2

1. Install **Blender** (free) and the **MPFB2** addon (MakeHuman Plugin for Blender 2 — assets are **CC0**).
2. Create a neutral **A-pose** base human (`female` and `male`), remove helper geometry, and bake/keep standard Blender **Shape Keys**.
3. Name your shape keys using any of these recognized keywords so FitCheck 3D drives them live from Height/Weight/Shape sliders:
   - Weight / softness: `weight`, `heavy`, `fat`, `soft`, `plus`
   - Skinny / lean: `skinny`, `thin`, `slim`
   - Muscle definition: `muscle`, `muscular`, `athletic`, `toned`
   - Midsection: `belly`, `stomach`, `abdomen`
   - Chest / Bust: `chest`, `bust`, `breast`
   - Hips / Glutes: `hip`, `hips`, `glute`
   - Shoulders: `shoulder`
4. Export via **File → Export → glTF 2.0 (`.glb`)**:
   - Format: `GLB`
   - Enable **Shape Keys** and **Normals**
5. Save as `public/models/female.glb` and `public/models/male.glb`, then reload FitCheck 3D.

For the built-in avatars, export the low-poly eye material with glTF alpha mode `MASK`. Use `BLEND` for the hair and eyebrows so their semitransparent texture edges remain visible.

Garments will automatically extract and offset fitted fabric shells directly from the morphed `.glb` surface normals so clothes conform to the real anatomy.
