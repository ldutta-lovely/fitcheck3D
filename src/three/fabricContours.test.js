import { describe, expect, it } from 'vitest';

import {
  smoothFabricContours,
  measureContourRoughness,
} from './fabricContours';

function createSections() {
  return Array.from({ length: 9 }, (_, row) => ({
    y: row * 0.025,
    centerX: 0,
    centerZ: 0,
    radiusX: 0.12,
    radiusZ: 0.12,
    radii: Array(32).fill(0.12),
  }));
}

describe('Conservative fabric contour smoothing', () => {
  it('preserves uniform contours', () => {
    const sections = createSections();
    const result = smoothFabricContours(sections);

    expect(result).toEqual(sections);
  });

  it('does not mutate the original sections', () => {
    const sections = createSections();
    sections[4].radii[8] = 0.15;

    const snapshot = JSON.stringify(sections);

    smoothFabricContours(sections);

    expect(JSON.stringify(sections)).toBe(snapshot);
  });

  it('never shrinks the sampled envelope', () => {
    const sections = createSections();
    sections[4].radii[8] = 0.15;

    const result = smoothFabricContours(sections);

    result.forEach((section, row) => {
      section.radii.forEach((radius, col) => {
        expect(radius).toBeGreaterThanOrEqual(
          sections[row].radii[col]
        );
      });
    });
  });

  it('limits radial expansion', () => {
    const sections = createSections();
    sections[4].radii[8] = 0.25;

    const result = smoothFabricContours(
      sections,
      { maxExpansion: 0.01 }
    );

    result.forEach((section, row) => {
      section.radii.forEach((radius, col) => {
        expect(
          radius - sections[row].radii[col]
        ).toBeLessThanOrEqual(0.010000001);
      });
    });
  });

  it('smooths angular discontinuities', () => {
    const sections = createSections();

    sections.forEach(section => {
      section.radii[8] = 0.15;
    });

    const before = measureContourRoughness(sections);

    const result = smoothFabricContours(sections);

    const after = measureContourRoughness(result);

    expect(after.angular).toBeLessThan(before.angular);
  });

  it('smooths vertical discontinuities', () => {
    const sections = createSections();

    sections[4].radii.fill(0.15);

    const before = measureContourRoughness(sections);

    const result = smoothFabricContours(sections);

    const after = measureContourRoughness(result);

    expect(after.vertical).toBeLessThan(before.vertical);
  });

  it('smooths across the circular UV seam', () => {
    const sections = createSections();

    sections.forEach(section => {
      section.radii[0] = 0.15;
    });

    const result = smoothFabricContours(sections);

    expect(result[4].radii[31]).toBeGreaterThan(0.12);
    expect(result[4].radii[1]).toBeGreaterThan(0.12);

    expect(result[4].radii[31]).toBeCloseTo(
      result[4].radii[1],
      10
    );
  });

  it('preserves section heights and centers', () => {
    const sections = createSections();

    sections[4].centerX = 0.02;
    sections[4].centerZ = -0.01;

    const result = smoothFabricContours(sections);

    result.forEach((section, index) => {
      expect(section.y).toBe(sections[index].y);

      expect(section.centerX).toBe(
        sections[index].centerX
      );

      expect(section.centerZ).toBe(
        sections[index].centerZ
      );
    });
  });

  it('preserves end rings during vertical smoothing', () => {
    const sections = createSections();

    sections[1].radii.fill(0.15);

    const result = smoothFabricContours(
      sections,
      { angularPasses: 0 }
    );

    expect(result[0]).toEqual(sections[0]);
    expect(result[8]).toEqual(sections[8]);
  });

  it('supports zero smoothing passes', () => {
    const sections = createSections();

    const result = smoothFabricContours(
      sections,
      {
        angularPasses: 0,
        verticalPasses: 0,
      }
    );

    expect(result).toEqual(sections);
  });

  it('rejects non-finite radial values', () => {
    const sections = createSections();
    sections[4].radii[8] = NaN;

    expect(() => smoothFabricContours(sections))
      .toThrow('Invalid section radii');
  });

  it('rejects inconsistent radial segment counts', () => {
    const sections = createSections();
    sections[4].radii.pop();

    expect(() => smoothFabricContours(sections))
      .toThrow('Invalid section radii');
  });

  it('rejects unordered sections', () => {
    const sections = createSections();
    sections[4].y = sections[3].y;

    expect(() => smoothFabricContours(sections))
      .toThrow('Sections must be strictly ascending');
  });

  it('rejects invalid smoothing parameters', () => {
    expect(() => smoothFabricContours(
      createSections(),
      { strength: 2 }
    )).toThrow('Invalid smoothing parameters');
  });

  it('rejects invalid smoothing pass counts', () => {
    expect(() => smoothFabricContours(
      createSections(),
      { verticalPasses: -1 }
    )).toThrow('Invalid smoothing pass count');
  });
});
