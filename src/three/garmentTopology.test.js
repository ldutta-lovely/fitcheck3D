import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

function makeGeometry(positions, indices) {
  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setIndex(indices);

  return geometry;
}

describe('Garment topology validation', () => {
  it('recognises an open cylindrical surface', () => {
    const geometry = new THREE.CylinderGeometry(
      0.1, 0.1, 0.5, 32, 8, true
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.connectedComponents).toBe(1);
    expect(report.boundaryLoops).toBe(2);
    expect(report.eulerCharacteristic).toBe(0);
    expect(report.nonManifoldEdges).toBe(0);
    expect(report.inconsistentWindingEdges).toBe(0);

    geometry.dispose();
  });

  it('recognises a closed surface', () => {
    const geometry = new THREE.BoxGeometry(
      1, 1, 1
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.connectedComponents).toBe(1);
    expect(report.boundaryLoops).toBe(0);
    expect(report.eulerCharacteristic).toBe(2);

    geometry.dispose();
  });

  it('recognises three connected boundary openings', () => {
    const positions = [];
    const indices = [];

    const width = 7;
    const height = 5;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        positions.push(x, y, 0);
      }
    }

    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        // Two internal openings.
        if (y === 1 && (x === 1 || x === 4)) {
          continue;
        }

        const a = y * width + x;
        const b = a + 1;
        const c = a + width;
        const d = c + 1;

        indices.push(a, b, c, b, d, c);
      }
    }

    const geometry = makeGeometry(
      positions, indices
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.boundaryLoops).toBe(3);
    expect(report.connectedComponents).toBe(1);
    expect(report.eulerCharacteristic).toBe(-1);
    expect(isTrouserTopology(report)).toBe(true);

    geometry.dispose();
  });

  it('detects disconnected components', () => {
    const geometry = makeGeometry(
      [
        0, 0, 0,
        1, 0, 0,
        0, 1, 0,
        3, 0, 0,
        4, 0, 0,
        3, 1, 0,
      ],
      [0, 1, 2, 3, 4, 5]
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.connectedComponents).toBe(2);
    expect(isTrouserTopology(report)).toBe(false);

    geometry.dispose();
  });

  it('detects duplicate faces', () => {
    const geometry = makeGeometry(
      [0, 0, 0, 1, 0, 0, 0, 1, 0],
      [0, 1, 2, 0, 1, 2]
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.duplicateFaces).toBe(1);
    expect(isTrouserTopology(report)).toBe(false);

    geometry.dispose();
  });

  it('detects degenerate faces', () => {
    const geometry = makeGeometry(
      [0, 0, 0, 1, 0, 0, 2, 0, 0],
      [0, 1, 2]
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.degenerateFaces).toBe(1);

    geometry.dispose();
  });

  it('detects inconsistent winding', () => {
    const geometry = makeGeometry(
      [
        0, 0, 0,
        1, 0, 0,
        0, 1, 0,
        0, -1, 0,
      ],
      [0, 1, 2, 0, 1, 3]
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.inconsistentWindingEdges).toBe(1);

    geometry.dispose();
  });

  it('detects non-manifold edges', () => {
    const geometry = makeGeometry(
      [
        0, 0, 0,
        1, 0, 0,
        0, 1, 0,
        0, -1, 0,
        0, 0, 1,
      ],
      [0, 1, 2, 1, 0, 3, 0, 1, 4]
    );

    const report = inspectGarmentTopology(geometry);

    expect(report.nonManifoldEdges).toBe(1);

    geometry.dispose();
  });

  it('rejects non-finite coordinates', () => {
    const geometry = makeGeometry(
      [NaN, 0, 0, 1, 0, 0, 0, 1, 0],
      [0, 1, 2]
    );

    expect(() =>
      inspectGarmentTopology(geometry)
    ).toThrow('Non-finite garment vertex');

    geometry.dispose();
  });

  it('rejects missing geometry attributes', () => {
    const geometry = new THREE.BufferGeometry();

    expect(() =>
      inspectGarmentTopology(geometry)
    ).toThrow('Invalid garment geometry');

    geometry.dispose();
  });
});
