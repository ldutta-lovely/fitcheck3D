import { Color, MeshPhysicalMaterial } from 'three';

export function createStudioSkinMaterial(skinTone, overrides = {}) {
  return new MeshPhysicalMaterial({
    color: skinTone.hex,
    metalness: 0,
    roughness: 0.70,
    specularIntensity: 0.85,
    sheen: 0.06,
    sheenRoughness: 0.93,
    sheenColor: new Color(skinTone.hex),
    clearcoat: 0,
    clearcoatRoughness: 0.90,
    ...overrides,
  });
}
