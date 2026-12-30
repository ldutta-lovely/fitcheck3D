import { describe, it, expect } from 'vitest';
import { SKIN_TONES } from '../types/schema.js';
import { createStudioSkinMaterial } from './skinMaterial.js';

const expectedFinish = {
  porcelain: [0.72, 0.04],
  light: [0.70, 0.05],
  wheatish: [0.68, 0.07],
  tan: [0.66, 0.08],
  brown: [0.64, 0.10],
  espresso: [0.62, 0.12],
};

describe('Day 8 studio skin material', () => {
  it.each(SKIN_TONES)('validates $label finish', (tone) => {
    const material = createStudioSkinMaterial(tone);
    const [roughness, sheen] = expectedFinish[tone.id];

    expect(material.color.getHexString())
      .toBe(tone.hex.slice(1).toLowerCase());

    expect(material.isMeshPhysicalMaterial).toBe(true);
    expect(material.metalness).toBe(0);
    expect(material.roughness).toBe(roughness);
    expect(material.sheen).toBe(sheen);
    expect(material.sheenRoughness).toBe(0.90);
    expect(material.clearcoat).toBe(0);
    expect(material.clearcoatRoughness).toBe(0.90);

    material.dispose();
  });

  it('preserves six distinct colours in luminance order', () => {
    expect(SKIN_TONES).toHaveLength(6);
    expect(new Set(SKIN_TONES.map(t => t.hex)).size).toBe(6);

    const luminances = SKIN_TONES.map(tone => {
      const material = createStudioSkinMaterial(tone);
      const { r, g, b } = material.color;
      material.dispose();
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });

    for (let i = 1; i < luminances.length; i++) {
      expect(luminances[i]).toBeLessThan(luminances[i - 1]);
    }
  });

  it('supports procedural roughness overrides', () => {
    const material = createStudioSkinMaterial(
      SKIN_TONES[0], { roughness: 0.68 }
    );

    expect(material.roughness).toBe(0.68);
    expect(material.sheen).toBe(0.04);

    material.dispose();
  });
});
