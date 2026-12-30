import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  reconstructContours,
  measureMeshSection,
  measureAvatarCircumferences,
} from './bodyCircumference';

function createCylinder(
  radius = 0.15,
  offsetX = 0,
  segments = 128
) {
  const geometry = new THREE.CylinderGeometry(
    radius,
    radius,
    1,
    segments,
    1,
    true
  );

  const position = geometry.getAttribute('position');

  const points = Array.from(
    { length: position.count },
    (_, i) => {
      const point = new THREE.Vector3()
        .fromBufferAttribute(position, i);

      point.x += offsetX;

      return point;
    }
  );

  return {
    points,
    indices: Array.from(geometry.index.array),
  };
}

describe('Geometric body circumference', () => {
  it('measures a known circular circumference', () => {
    const mesh = createCylinder();

    const result = measureMeshSection(
      mesh.points,
      mesh.indices,
      0.1
    );

    expect(result.status).toBe('measured');

    expect(
      Math.abs(
        result.circumferenceCm -
        2 * Math.PI * 0.15 * 100
      )
    ).toBeLessThan(0.1);
  });

  it('excludes separate lateral arm contours', () => {
    const torso = createCylinder(0.15);
    const leftArm = createCylinder(0.04, -0.3);
    const rightArm = createCylinder(0.04, 0.3);

    const points = [
      ...torso.points,
      ...leftArm.points,
      ...rightArm.points,
    ];

    const indices = [
      ...torso.indices,
      ...leftArm.indices.map(
        (i) => i + torso.points.length
      ),
      ...rightArm.indices.map(
        (i) =>
          i + torso.points.length +
          leftArm.points.length
      ),
    ];

    const result = measureMeshSection(
      points,
      indices,
      0.1
    );

    expect(result.status).toBe('measured');
    expect(result.contourCount).toBe(3);
    expect(result.circumferenceCm).toBeCloseTo(94.2, 1);
  });

  it('rejects an open contour', () => {
    const result = reconstructContours([
      [{ x: 0, z: 0 }, { x: 1, z: 0 }],
      [{ x: 1, z: 0 }, { x: 1, z: 1 }],
    ]);

    expect(result.contours).toHaveLength(0);
    expect(result.rejectedComponents).toBe(1);
  });

  it('rejects a missing cross-section', () => {
    const mesh = createCylinder();

    const result = measureMeshSection(
      mesh.points,
      mesh.indices,
      2
    );

    expect(result.status).toBe('unavailable');
    expect(result.circumferenceCm).toBeNull();
  });

  it('measures increasing circumference with radius', () => {
    const small = createCylinder(0.12);
    const large = createCylinder(0.20);

    const a = measureMeshSection(
      small.points, small.indices, 0.1
    );

    const b = measureMeshSection(
      large.points, large.indices, 0.1
    );

    expect(b.circumferenceCm)
      .toBeGreaterThan(a.circumferenceCm);
  });

  it('rejects multiple central contours', () => {
    const outer = createCylinder(0.20);
    const inner = createCylinder(0.10);

    const result = measureMeshSection(
      [...outer.points, ...inner.points],
      [
        ...outer.indices,
        ...inner.indices.map(
          (i) => i + outer.points.length
        ),
      ],
      0.1
    );

    expect(result.status).toBe('unavailable');
    expect(result.circumferenceCm).toBeNull();
  });

  it('rejects an avatar without baked deformation', () => {
    expect(
      measureAvatarCircumferences(
        new THREE.Group(),
        new THREE.Mesh()
      )
    ).toBeNull();
  });
});
