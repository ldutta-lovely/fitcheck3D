import { Color, MeshPhysicalMaterial } from 'three';

const TONE_FINISH = {
  porcelain: { roughness: 0.72, sheen: 0.04 },
  light:     { roughness: 0.70, sheen: 0.05 },
  wheatish:  { roughness: 0.68, sheen: 0.07 },
  tan:       { roughness: 0.66, sheen: 0.08 },
  brown:     { roughness: 0.64, sheen: 0.10 },
  espresso:  { roughness: 0.62, sheen: 0.12 },
};

export function createStudioSkinMaterial(skinTone, overrides = {}) {
  const finish = TONE_FINISH[skinTone.id] ?? {
    roughness: 0.66,
    sheen: 0.08,
  };

  return new MeshPhysicalMaterial({
    color: skinTone.hex,
    metalness: 0,
    roughness: finish.roughness,
    sheen: finish.sheen,
    sheenRoughness: 0.90,
    sheenColor: new Color(skinTone.hex),
    clearcoat: 0,
    clearcoatRoughness: 0.90,
    ...overrides,
  });
}
