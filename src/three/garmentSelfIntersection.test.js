// @vitest-environment node

import * as THREE from 'three';

import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  inspectGarmentSelfIntersection,
} from './garmentSelfIntersection';

function makeGeometry(points, indices) {
  const geometry =
    new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flat(),
      3
    )
  );

  geometry.setIndex(indices);

  return geometry;
}

describe('garment self-intersection', () => {
  it('detects crossing triangles', () => {
    const geometry = makeGeometry(
      [
        [-1, -1, 0],
        [1, -1, 0],
        [0, 1, 0],
        [0, -0.5, -1],
        [0, -0.5, 1],
        [0, 0.5, 0],
      ],
      [0, 1, 2, 3, 4, 5]
    );

    try {
      const result =
        inspectGarmentSelfIntersection(
          geometry
        );

      expect(
        result.selfIntersectionPairs
      ).toBe(1);

      expect(
        result.affectedTriangles
      ).toBe(2);

      expect(
        result.selfIntersectionFree
      ).toBe(false);

    } finally {
      geometry.dispose();
    }
  });

  it('accepts separated triangles', () => {
    const geometry = makeGeometry(
      [
        [-1, -1, 0],
        [1, -1, 0],
        [0, 1, 0],
        [-1, -1, 2],
        [1, -1, 2],
        [0, 1, 2],
      ],
      [0, 1, 2, 3, 4, 5]
    );

    try {
      expect(
        inspectGarmentSelfIntersection(
          geometry
        ).selfIntersectionPairs
      ).toBe(0);

    } finally {
      geometry.dispose();
    }
  });

  it('excludes shared-edge adjacency', () => {
    const geometry = makeGeometry(
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
      [0, 1, 2, 0, 2, 3]
    );

    try {
      const result =
        inspectGarmentSelfIntersection(
          geometry
        );

      expect(
        result.selfIntersectionPairs
      ).toBe(0);

      expect(
        result.adjacentPairsSkipped
      ).toBeGreaterThan(0);

    } finally {
      geometry.dispose();
    }
  });

  it('preserves original geometry', () => {
    const geometry = makeGeometry(
      [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
      [0, 1, 2]
    );

    try {
      const positions = Array.from(
        geometry.getAttribute(
          'position'
        ).array
      );

      const indices = Array.from(
        geometry.index.array
      );

      inspectGarmentSelfIntersection(
        geometry
      );

      expect(
        Array.from(
          geometry.getAttribute(
            'position'
          ).array
        )
      ).toEqual(positions);

      expect(
        Array.from(geometry.index.array)
      ).toEqual(indices);

    } finally {
      geometry.dispose();
    }
  });

  it('rejects non-indexed geometry', () => {
    const geometry =
      new THREE.BufferGeometry();

    try {
      expect(() =>
        inspectGarmentSelfIntersection(
          geometry
        )
      ).toThrow('Indexed geometry required');

    } finally {
      geometry.dispose();
    }
  });
});
