import { describe, it, expect } from 'vitest';
import { SKIN_TONES } from '../types/schema.js';
import { createStudioSkinMaterial } from './skinMaterial.js';

describe('Day 8 studio skin material', () => {
  it.each(SKIN_TONES)('uses the shared finish for $label', (tone) => {
    const material = createStudioSkinMaterial(tone);

    expect(material.color.getHexString())
      .toBe(tone.hex.slice(1).toLowerCase());

    expect(material.isMeshPhysicalMaterial).toBe(true);
    expect(material.metalness).toBe(0);
    expect(material.roughness).toBe(0.70);
    expect(material.specularIntensity).toBe(0.85);
    expect(material.sheen).toBe(0.06);
    expect(material.sheenRoughness).toBe(0.93);
    expect(material.sheenColor.equals(material.color)).toBe(true);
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

  it('supports procedural bump scale with the shared finish', () => {
    const material = createStudioSkinMaterial(
      SKIN_TONES[0], { bumpScale: 0.004 }
    );

    expect(material.bumpScale).toBe(0.004);
    expect(material.roughness).toBe(0.70);
    expect(material.sheen).toBe(0.06);

    material.dispose();
  });
});
