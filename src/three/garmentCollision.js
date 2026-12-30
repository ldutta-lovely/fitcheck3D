import * as THREE from 'three';

import { MeshBVH } from 'three-mesh-bvh';

import { getFullBodyIndex } from './bodyVisibility';

export function createCollisionBody(
  wrapper,
  body
) {
  wrapper.updateWorldMatrix(true, true);

  const fullIndex = getFullBodyIndex(body);

  if (!fullIndex) {
    throw new Error('Complete body index unavailable');
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    body.geometry.getAttribute('position').clone()
  );

  geometry.setIndex(fullIndex);

  const transform = new THREE.Matrix4()
    .copy(wrapper.matrixWorld)
    .invert()
    .multiply(body.matrixWorld);

  geometry.applyMatrix4(transform);

  geometry.computeBoundingBox();

  return geometry;
}

export function inspectBodyGarmentCollision(
  bodyGeometry,
  garmentGeometry
) {
  const body = bodyGeometry.clone();
  const garment = garmentGeometry.clone();

  try {
    const bodyBVH = new MeshBVH(body, {
      indirect: true,
    });

    const garmentBVH = new MeshBVH(garment, {
      indirect: true,
    });

    const identity = new THREE.Matrix4();

    const bodyTriangles = new Set();
    const garmentTriangles = new Set();

    const regions = {
      lowerLeg: 0,
      knee: 0,
      thigh: 0,
      crotch: 0,
      pelvis: 0,
      waist: 0,
    };

    const bounds = body.boundingBox ||
      new THREE.Box3().setFromBufferAttribute(
        body.getAttribute('position')
      );

    const height = bounds.max.y - bounds.min.y;

    let intersectionPairs = 0;

    const center = new THREE.Vector3();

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

          bodyTriangles.add(bodyIndex);
          garmentTriangles.add(garmentIndex);

          garmentTriangle.getMidpoint(center);

          const y =
            (center.y - bounds.min.y) / height;

          const region =
            y < 0.20 ? 'lowerLeg' :
            y < 0.30 ? 'knee' :
            y < 0.40 ? 'thigh' :
            y < 0.49 ? 'crotch' :
            y < 0.57 ? 'pelvis' :
            'waist';

          regions[region]++;

          // Continue traversal to collect all pairs.
          return false;
        },
      }
    );

    const position =
      garment.getAttribute('position');

    const point = new THREE.Vector3();

    let minimumDistance = Infinity;
    let maximumDistance = 0;
    let totalDistance = 0;
    let nearSurfaceVertices = 0;

    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);

      const result =
        bodyBVH.closestPointToPoint(point, {});

      if (
        !result ||
        !Number.isFinite(result.distance)
      ) {
        throw new Error(
          'Invalid closest surface distance'
        );
      }

      minimumDistance = Math.min(
        minimumDistance,
        result.distance
      );

      maximumDistance = Math.max(
        maximumDistance,
        result.distance
      );

      totalDistance += result.distance;

      if (result.distance < 0.002) {
        nearSurfaceVertices++;
      }
    }

    return {
      bodyTriangles: body.index.count / 3,
      garmentTriangles: garment.index.count / 3,
      intersectionPairs,
      intersectingBodyTriangles:
        bodyTriangles.size,
      intersectingGarmentTriangles:
        garmentTriangles.size,
      regions,
      sampledVertices: position.count,
      nearSurfaceVertices,
      minimumDistanceCm:
        minimumDistance * 100,
      maximumDistanceCm:
        maximumDistance * 100,
      meanDistanceCm:
        totalDistance / position.count * 100,
      intersectionFree:
        intersectionPairs === 0,
      signedClearanceValidated: false,
    };

  } finally {
    body.dispose();
    garment.dispose();
  }
}
