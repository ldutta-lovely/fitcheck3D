import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  measureLegRingSeparation,
  selectTrouserJunction,
} from './trouserJunction';

function makeSeparation(gaps) {
  return gaps.map((gap, row) => ({
    row,
    y: row * 0.02,
    gap,
  }));
}

function makeLeg(centerX, radius = 0.05) {
  const positions = [];

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col <= 16; col++) {
      const angle = col / 16 * Math.PI * 2;

      positions.push(
        centerX + radius * Math.cos(angle),
        row * 0.02,
        radius * Math.sin(angle)
      );
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  return geometry;
}

describe('Adaptive trouser junction', () => {
  it('measures separated leg rings', () => {
    const left = makeLeg(-0.10);
    const right = makeLeg(0.10);

    const result = measureLegRingSeparation(
      left, right, 16
    );

    expect(result).toHaveLength(3);

    result.forEach(section => {
      expect(section.gap).toBeCloseTo(0.10, 6);
    });

    left.dispose();
    right.dispose();
  });

  it('detects overlapping projections', () => {
    const left = makeLeg(-0.03);
    const right = makeLeg(0.03);

    const result = measureLegRingSeparation(
      left, right, 16
    );

    result.forEach(section => {
      expect(section.gap).toBeCloseTo(-0.04, 6);
    });

    left.dispose();
    right.dispose();
  });

  it('retains all safely separated rings', () => {
    const result = selectTrouserJunction(
      makeSeparation(Array(12).fill(0.02))
    );

    expect(result.status).toBe('selected');
    expect(result.junctionIndex).toBe(11);
    expect(result.retainedRings).toBe(12);
    expect(result.discardedRings).toBe(0);
  });

  it('selects the last safe ring before overlap', () => {
    const result = selectTrouserJunction(
      makeSeparation([
        ...Array(10).fill(0.02),
        -0.01,
        -0.02,
      ])
    );

    expect(result.status).toBe('selected');
    expect(result.junctionIndex).toBe(9);
    expect(result.firstUnsafeRing).toBe(10);
    expect(result.discardedRings).toBe(2);
  });

  it('enforces a positive safety gap', () => {
    const result = selectTrouserJunction(
      makeSeparation([
        ...Array(10).fill(0.02),
        0.003,
        -0.01,
      ])
    );

    expect(result.junctionIndex).toBe(9);
  });

  it('does not resume after an unsafe ring', () => {
    const result = selectTrouserJunction(
      makeSeparation([
        ...Array(10).fill(0.02),
        -0.01,
        0.02,
        0.03,
      ])
    );

    expect(result.junctionIndex).toBe(9);
    expect(result.discardedRings).toBe(3);
  });

  it('rejects insufficient separated rings', () => {
    const result = selectTrouserJunction(
      makeSeparation([
        ...Array(5).fill(0.02),
        -0.01,
      ])
    );

    expect(result.status).toBe('unavailable');
  });

  it('handles immediate overlap safely', () => {
    const result = selectTrouserJunction(
      makeSeparation(Array(12).fill(-0.01))
    );

    expect(result.status).toBe('unavailable');
    expect(result.retainedRings).toBe(0);
  });

  it('rejects invalid gap values', () => {
    expect(() => selectTrouserJunction(
      makeSeparation([0.02, NaN])
    )).toThrow('Invalid separation section');
  });

  it('rejects invalid safety parameters', () => {
    expect(() => selectTrouserJunction(
      makeSeparation(Array(12).fill(0.02)),
      { minimumGap: -0.01 }
    )).toThrow('Invalid junction options');
  });

  it('rejects incompatible geometry', () => {
    const left = makeLeg(-0.10);
    const right = new THREE.BufferGeometry();

    expect(() => measureLegRingSeparation(
      left, right, 16
    )).toThrow('Incompatible leg geometry');

    left.dispose();
    right.dispose();
  });

  it('preserves input separation data', () => {
    const input = makeSeparation(
      Array(12).fill(0.02)
    );

    const snapshot = JSON.stringify(input);

    selectTrouserJunction(input);

    expect(JSON.stringify(input)).toBe(snapshot);
  });
});
