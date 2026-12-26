# Realistic 3D Base Meshes (`.glb`)

FitCheck 3D automatically loads realistic sculpted human meshes if placed here:

- `female.glb`
- `male.glb`

When missing, the app falls back to the built-in procedural mannequin. You can also test any `.glb` directly from the **Upload .glb** button in the left **Body Profile** panel.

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

Garments will automatically extract and offset fitted fabric shells directly from the morphed `.glb` surface normals so clothes conform to the real anatomy.
