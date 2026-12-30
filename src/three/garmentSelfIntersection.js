import * as THREE from 'three';

import {
  MeshBVH,
} from 'three-mesh-bvh';

export function inspectGarmentSelfIntersection(
  geometry
) {
  if (
    !geometry.index ||
    !geometry.getAttribute('position')
  ) {
    throw new Error(
      'Indexed geometry required'
    );
  }

  const first = geometry.clone();
  const second = geometry.clone();

  try {
    const firstBVH = new MeshBVH(
      first,
      { indirect: true }
    );

    const secondBVH = new MeshBVH(
      second,
      { indirect: true }
    );

    const identity = new THREE.Matrix4();

    const affected = new Set();
    const pairs = [];

    let testedPairs = 0;
    let adjacentPairsSkipped = 0;

    function vertices(index, face) {
      return [
        index.getX(face * 3),
        index.getX(face * 3 + 1),
        index.getX(face * 3 + 2),
      ];
    }

    firstBVH.bvhcast(
      secondBVH,
      identity,
      {
        intersectsTriangles(
          triangleA,
          triangleB,
          indexA,
          indexB
        ) {
          const faceA =
            firstBVH.resolveTriangleIndex(
              indexA
            );

          const faceB =
            secondBVH.resolveTriangleIndex(
              indexB
            );

          if (faceA >= faceB) {
            return false;
          }

          const a = vertices(
            first.index,
            faceA
          );

          const b = vertices(
            second.index,
            faceB
          );

          if (
            a.some(vertex =>
              b.includes(vertex)
            )
          ) {
            adjacentPairsSkipped++;
            return false;
          }

          testedPairs++;

          if (
            triangleA.intersectsTriangle(
              triangleB
            )
          ) {
            affected.add(faceA);
            affected.add(faceB);

            pairs.push({
              faceA,
              faceB,
            });
          }

          return false;
        },
      }
    );

    return {
      triangles:
        geometry.index.count / 3,
      testedPairs,
      adjacentPairsSkipped,
      selfIntersectionPairs:
        pairs.length,
      affectedTriangles:
        affected.size,
      selfIntersectionFree:
        pairs.length === 0,
      pairs,
      method:
        'non-adjacent-triangle-bvh',
      adjacentOverlapValidated: false,
    };

  } finally {
    first.dispose();
    second.dispose();
  }
}
