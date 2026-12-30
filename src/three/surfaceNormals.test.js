import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  smoothSourceVertexNormals,
} from './surfaceNormals';

function createSeamGeometry() {
  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,

      0, 0, 0,
      0, 1, 0,
      0, 0, 1,
    ], 3)
  );

  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([
      0, 0,
      1, 0,
      0, 1,
      1, 1,
      0, 1,
      1, 0,
    ], 2)
  );

  geometry.setIndex([0, 1, 2, 3, 4, 5]);

  return geometry;
}

describe('Source vertex normal smoothing', () => {
  it('smooths duplicated vertices sharing source IDs', () => {
    const geometry = createSeamGeometry();

    const ids = new THREE.Float32BufferAttribute(
      [0, 1, 2, 0, 2, 3], 1
    );

    expect(smoothSourceVertexNormals(
      geometry, ids
    )).toBe(4);

    const normal = geometry.attributes.normal;

    const a = new THREE.Vector3()
      .fromBufferAttribute(normal, 0);

    const b = new THREE.Vector3()
      .fromBufferAttribute(normal, 3);

    expect(a.distanceTo(b)).toBeLessThan(0.000001);
    expect(a.length()).toBeCloseTo(1, 6);
  });

  it('does not merge distinct source IDs', () => {
    const geometry = createSeamGeometry();

    const ids = new THREE.Float32BufferAttribute(
      [0, 1, 2, 3, 4, 5], 1
    );

    expect(smoothSourceVertexNormals(
      geometry, ids
    )).toBe(0);

    const normal = geometry.attributes.normal;

    const a = new THREE.Vector3()
      .fromBufferAttribute(normal, 0);

    const b = new THREE.Vector3()
      .fromBufferAttribute(normal, 3);

    expect(a.distanceTo(b)).toBeGreaterThan(0.5);
  });

  it('preserves positions, UVs and triangle indices', () => {
    const geometry = createSeamGeometry();

    const original = {
      position: Array.from(
        geometry.attributes.position.array
      ),
      uv: Array.from(
        geometry.attributes.uv.array
      ),
      index: Array.from(
        geometry.index.array
      ),
    };

    const ids = new THREE.Float32BufferAttribute(
      [0, 1, 2, 0, 2, 3], 1
    );

    smoothSourceVertexNormals(geometry, ids);

    expect(Array.from(
      geometry.attributes.position.array
    )).toEqual(original.position);

    expect(Array.from(
      geometry.attributes.uv.array
    )).toEqual(original.uv);

    expect(Array.from(
      geometry.index.array
    )).toEqual(original.index);
  });

  it('rejects incomplete source vertex attributes', () => {
    const geometry = createSeamGeometry();

    const ids = new THREE.Float32BufferAttribute(
      [0, 1], 1
    );

    expect(() => smoothSourceVertexNormals(
      geometry, ids
    )).toThrow();
  });

  it('rejects invalid source vertex IDs', () => {
    const geometry = createSeamGeometry();

    const ids = new THREE.Float32BufferAttribute(
      [0, 1, 2, -1, 4, 5], 1
    );

    expect(() => smoothSourceVertexNormals(
      geometry, ids
    )).toThrow();
  });
});
