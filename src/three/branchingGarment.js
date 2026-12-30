import * as THREE from 'three';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

import {
  measureLegRingSeparation,
} from './trouserJunction';

/**
 * Connect two retained leg surfaces into a
 * single branching garment surface.
 *
 * This is a topology prototype, not a complete
 * anatomically fitted garment.
 */

export function buildBranchingGarment(
  leftGeometry,
  rightGeometry,
  junction,
  {
    radialSegments = 64,
    rise = 0.03,
  } = {}
) {
  if (
    !Number.isInteger(radialSegments) ||
    radialSegments < 8 ||
    radialSegments % 2 !== 0 ||
    !Number.isFinite(rise) ||
    rise <= 0 ||
    junction?.status !== 'selected'
  ) {
    throw new Error('Invalid branching options');
  }

  const stride = radialSegments + 1;
  const retained = junction.retainedRings;

  const separation = measureLegRingSeparation(
    leftGeometry,
    rightGeometry,
    radialSegments
  );

  if (
    !Number.isInteger(retained) ||
    retained < 2 ||
    retained > separation.length ||
    separation.slice(0, retained).some(
      section => section.gap <= 0
    )
  ) {
    throw new Error('Invalid retained leg geometry');
  }

  const positions = [];
  const indices = [];
  const uvs = [];

  function addVertex(x, y, z, u, v) {
    const id = positions.length / 3;

    positions.push(x, y, z);
    uvs.push(u, v);

    return id;
  }

  function appendLeg(geometry) {
    const source = geometry.getAttribute('position');

    const offset = positions.length / 3;

    for (let row = 0; row < retained; row++) {
      for (let col = 0; col <= radialSegments; col++) {
        const id = row * stride + col;

        addVertex(
          source.getX(id),
          source.getY(id),
          source.getZ(id),
          col / radialSegments,
          row / retained
        );
      }
    }

    for (let row = 0; row < retained - 1; row++) {
      for (let col = 0; col < radialSegments; col++) {
        const a = offset + row * stride + col;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;

        indices.push(a, c, b, b, c, d);
      }
    }

    return Array.from(
      { length: radialSegments },
      (_, col) =>
        offset + (retained - 1) * stride + col
    );
  }

  const left = appendLeg(leftGeometry);
  const right = appendLeg(rightGeometry);

  function point(id) {
    return new THREE.Vector3(
      positions[id * 3],
      positions[id * 3 + 1],
      positions[id * 3 + 2]
    );
  }

  function findFacingEdge(ring, direction) {
    let best = -Infinity;
    let selected = 0;

    for (let i = 0; i < ring.length; i++) {
      const a = point(ring[i]);

      const b = point(
        ring[(i + 1) % ring.length]
      );

      const score =
        direction * (a.x + b.x) / 2;

      if (score > best) {
        best = score;
        selected = i;
      }
    }

    return selected;
  }

  const li = findFacingEdge(left, 1);
  const ri = findFacingEdge(right, -1);

  const la = left[li];
  const lb = left[(li + 1) % radialSegments];

  const ra = right[ri];
  const rb = right[(ri + 1) % radialSegments];

  // Connect both leg boundaries with consistent
  // triangle winding.
  indices.push(lb, la, rb);
  indices.push(lb, rb, ra);

  function walkRing(ring, removedEdge) {
    return Array.from(
      { length: ring.length },
      (_, i) => ring[
        (removedEdge + 1 + i) % ring.length
      ]
    );
  }

  const boundary = [
    ...walkRing(left, li),
    ...walkRing(right, ri),
  ];

  const upper = boundary.map((id, i) => {
    const p = point(id);

    return addVertex(
      p.x,
      p.y + rise,
      p.z,
      i / boundary.length,
      1
    );
  });

  for (let i = 0; i < boundary.length; i++) {
    const next = (i + 1) % boundary.length;

    const a = boundary[i];
    const b = boundary[next];
    const c = upper[i];
    const d = upper[next];

    indices.push(a, c, b, b, c, d);
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(uvs, 2)
  );

  geometry.setIndex(indices);

  try {
    smoothSurfaceNormals(geometry);

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const topology = inspectGarmentTopology(
      geometry
    );

    if (!isTrouserTopology(topology)) {
      throw new Error(
        `Invalid branching topology: ${
          JSON.stringify(topology)
        }`
      );
    }

    geometry.userData.branchingGarment = {
      retainedRings: retained,
      upperBoundary: upper,
      completeGarment: false,
      topology,
    };

    return geometry;

  } catch (error) {
    geometry.dispose();
    throw error;
  }
}
