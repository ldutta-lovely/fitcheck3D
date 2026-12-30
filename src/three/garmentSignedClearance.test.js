import * as THREE from 'three';

import {
  describe,
  it,
  expect,
} from 'vitest';

import {
  inspectSignedClearance,
} from './garmentSignedClearance';

function sampleGeometry(points) {
  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flat(),
      3
    )
  );

  return geometry;
}

function inspect(points) {
  const body = new THREE.BoxGeometry(2, 2, 2);
  const garment = sampleGeometry(points);

  try {
    return inspectSignedClearance(
      body,
      garment
    );
  } finally {
    body.dispose();
    garment.dispose();
  }
}

describe('Garment signed clearance', () => {
  it('identifies outside vertices', () => {
    const result = inspect([
      [1.1, 0, 0],
      [-1.1, 0, 0],
      [0, 1.1, 0],
      [0, 0, -1.1],
    ]);

    expect(result.outsideVertices).toBe(4);
    expect(result.insideVertices).toBe(0);
  });

  it('identifies inside vertices', () => {
    const result = inspect([
      [0.9, 0, 0],
      [-0.9, 0, 0],
      [0, 0.9, 0],
      [0, 0, -0.9],
    ]);

    expect(result.insideVertices).toBe(4);

    expect(
      result.maximumPenetrationCm
    ).toBeCloseTo(10, 3);
  });

  it('identifies ambiguous surface contact', () => {
    const result = inspect([
      [1, 0, 0],
      [-1, 0, 0],
    ]);

    expect(result.ambiguousVertices).toBe(2);
  });

  it('detects insufficient outward clearance', () => {
    const result = inspect([
      [1.001, 0, 0],
    ]);

    expect(result.outsideVertices).toBe(1);

    expect(
      result.insufficientClearance
    ).toBe(1);
  });

  it('accounts for every sampled vertex', () => {
    const result = inspect([
      [1.1, 0, 0],
      [0.9, 0, 0],
      [1, 0, 0],
    ]);

    expect(
      result.outsideVertices +
      result.insideVertices +
      result.ambiguousVertices
    ).toBe(result.sampledVertices);
  });

  it('does not claim exact containment validation', () => {
    const result = inspect([
      [1.1, 0, 0],
    ]);

    expect(result.approximate).toBe(true);

    expect(
      result.containmentValidated
    ).toBe(false);
  });
});
