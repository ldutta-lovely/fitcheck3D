import * as THREE from 'three';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

export function subdivideIntersectingFaces(
  geometry,
  faceIndices
) {
  const position =
    geometry.getAttribute('position');

  const uv = geometry.getAttribute('uv');
  const index = geometry.index;

  if (
    !position ||
    !index ||
    index.count % 3 !== 0
  ) {
    throw new Error('Indexed triangles required');
  }

  const faceCount = index.count / 3;

  const selected = new Set(faceIndices);

  for (const face of selected) {
    if (
      !Number.isInteger(face) ||
      face < 0 ||
      face >= faceCount
    ) {
      throw new Error('Invalid face index');
    }
  }

  const positions = Array.from(
    position.array
  );

  const uvs = uv
    ? Array.from(uv.array)
    : null;

  const markedEdges = new Set();

  const midpoints = new Map();

  const indices = [];

  function edgeKey(a, b) {
    return a < b
      ? `${a}:${b}`
      : `${b}:${a}`;
  }

  for (const face of selected) {
    const a = index.getX(face * 3);
    const b = index.getX(face * 3 + 1);
    const c = index.getX(face * 3 + 2);

    markedEdges.add(edgeKey(a, b));
    markedEdges.add(edgeKey(b, c));
    markedEdges.add(edgeKey(c, a));
  }

  function midpoint(a, b) {
    const key = edgeKey(a, b);

    if (midpoints.has(key)) {
      return midpoints.get(key);
    }

    const id = positions.length / 3;

    positions.push(
      (positions[a * 3] +
        positions[b * 3]) / 2,
      (positions[a * 3 + 1] +
        positions[b * 3 + 1]) / 2,
      (positions[a * 3 + 2] +
        positions[b * 3 + 2]) / 2
    );

    if (uvs) {
      uvs.push(
        (uvs[a * 2] +
          uvs[b * 2]) / 2,
        (uvs[a * 2 + 1] +
          uvs[b * 2 + 1]) / 2
      );
    }

    midpoints.set(key, id);

    return id;
  }

  let refinedFaces = 0;

  for (
    let face = 0;
    face < faceCount;
    face++
  ) {
    const a = index.getX(face * 3);
    const b = index.getX(face * 3 + 1);
    const c = index.getX(face * 3 + 2);

    const ab = markedEdges.has(
      edgeKey(a, b)
    ) ? midpoint(a, b) : null;

    const bc = markedEdges.has(
      edgeKey(b, c)
    ) ? midpoint(b, c) : null;

    const ca = markedEdges.has(
      edgeKey(c, a)
    ) ? midpoint(c, a) : null;

    const count =
      Number(ab !== null) +
      Number(bc !== null) +
      Number(ca !== null);

    if (count === 0) {
      indices.push(a, b, c);
      continue;
    }

    refinedFaces++;

    if (count === 3) {
      indices.push(
        a, ab, ca,
        ab, b, bc,
        ca, bc, c,
        ab, bc, ca
      );

    } else if (count === 1) {
      if (ab !== null) {
        indices.push(
          a, ab, c,
          ab, b, c
        );

      } else if (bc !== null) {
        indices.push(
          b, bc, a,
          bc, c, a
        );

      } else {
        indices.push(
          c, ca, b,
          ca, a, b
        );
      }

    } else if (ab === null) {
      indices.push(
        c, ca, bc,
        a, b, bc,
        a, bc, ca
      );

    } else if (bc === null) {
      indices.push(
        a, ab, ca,
        b, c, ca,
        b, ca, ab
      );

    } else {
      indices.push(
        b, bc, ab,
        c, a, ab,
        c, ab, bc
      );
    }
  }

  const output = new THREE.BufferGeometry();

  output.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      positions,
      3
    )
  );

  if (uvs) {
    output.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(
        uvs,
        2
      )
    );
  }

  output.setIndex(indices);

  smoothSurfaceNormals(output);

  output.computeBoundingBox();
  output.computeBoundingSphere();

  const topology =
    inspectGarmentTopology(output);

  if (!isTrouserTopology(topology)) {
    output.dispose();

    throw new Error(
      'Subdivision changed trouser topology'
    );
  }

  output.userData = {
    ...geometry.userData,
    localSubdivision: {
      selectedFaces: selected.size,
      refinedFaces,
      addedVertices:
        positions.length / 3 -
        position.count,
      originalTriangles: faceCount,
      refinedTriangles:
        indices.length / 3,
      topology,
    },
  };

  return output;
}
