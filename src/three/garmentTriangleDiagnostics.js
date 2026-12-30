import * as THREE from 'three';

import {
  MeshBVH,
} from 'three-mesh-bvh';

export function inspectIntersectingTriangles(
  bodyGeometry,
  garmentGeometry
) {
  const body = bodyGeometry.clone();
  const garment = garmentGeometry.clone();

  try {
    body.computeBoundingBox();

    const bounds = body.boundingBox;

    const height =
      bounds.max.y - bounds.min.y;

    const bodyBVH = new MeshBVH(
      body,
      { indirect: true }
    );

    const garmentBVH = new MeshBVH(
      garment,
      { indirect: true }
    );

    const identity = new THREE.Matrix4();

    const records = new Map();

    const midpoint = new THREE.Vector3();

    let intersectionPairs = 0;

    function classifyRegion(y) {
      const normalized =
        (y - bounds.min.y) / height;

      if (normalized < 0.20) return 'lowerLeg';
      if (normalized < 0.30) return 'knee';
      if (normalized < 0.40) return 'thigh';
      if (normalized < 0.49) return 'crotch';
      if (normalized < 0.57) return 'pelvis';

      return 'waist';
    }

    bodyBVH.bvhcast(
      garmentBVH,
      identity,
      {
        intersectsTriangles(
          bodyTriangle,
          garmentTriangle,
          bodyIndex,
          garmentIndex
        ) {
          if (
            !bodyTriangle.intersectsTriangle(
              garmentTriangle
            )
          ) {
            return false;
          }

          intersectionPairs++;

          const faceIndex =
            garmentBVH.resolveTriangleIndex(
              garmentIndex
            );

          if (!records.has(faceIndex)) {
            const triangle = garmentTriangle;

            const edges = [
              triangle.a.distanceTo(triangle.b),
              triangle.b.distanceTo(triangle.c),
              triangle.c.distanceTo(triangle.a),
            ];

            triangle.getMidpoint(midpoint);

            records.set(faceIndex, {
              faceIndex,
              region: classifyRegion(midpoint.y),
              midpoint: midpoint.toArray(),
              areaCm2:
                triangle.getArea() * 10000,
              maximumEdgeCm:
                Math.max(...edges) * 100,
              minimumEdgeCm:
                Math.min(...edges) * 100,
              intersectionPairs: 0,
            });
          }

          records.get(faceIndex)
            .intersectionPairs++;

          return false;
        },
      }
    );

    const triangles = [...records.values()];

    triangles.sort(
      (a, b) =>
        b.intersectionPairs -
        a.intersectionPairs
    );

    const regions = {};

    for (const triangle of triangles) {
      const region = triangle.region;

      regions[region] =
        (regions[region] ?? 0) + 1;
    }

    return {
      intersectionPairs,
      affectedTriangles: triangles.length,
      regions,
      maximumEdgeCm: Math.max(
        0,
        ...triangles.map(
          item => item.maximumEdgeCm
        )
      ),
      meanEdgeCm: triangles.length
        ? triangles.reduce(
            (sum, item) =>
              sum + item.maximumEdgeCm,
            0
          ) / triangles.length
        : 0,
      triangles,
    };

  } finally {
    body.dispose();
    garment.dispose();
  }
}
