import * as THREE from 'three';

import {
  MeshBVH,
} from 'three-mesh-bvh';

export function inspectSignedClearance(
  bodyGeometry,
  garmentGeometry,
  {
    tolerance = 0.0005,
    minimumClearance = 0.002,
  } = {}
) {
  if (
    !Number.isFinite(tolerance) ||
    tolerance < 0 ||
    !Number.isFinite(minimumClearance) ||
    minimumClearance < tolerance
  ) {
    throw new Error('Invalid clearance thresholds');
  }

  const body = bodyGeometry.clone();

  try {
    const bodyPosition =
      body.getAttribute('position');

    const garmentPosition =
      garmentGeometry.getAttribute('position');

    if (
      !body.index ||
      !bodyPosition ||
      !garmentPosition ||
      garmentPosition.count === 0
    ) {
      throw new Error('Invalid clearance geometry');
    }

    body.computeBoundingBox();

    const bounds = body.boundingBox;

    const height =
      bounds.max.y - bounds.min.y;

    const bvh = new MeshBVH(
      body,
      { indirect: true }
    );

    const point = new THREE.Vector3();

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();

    const normal = new THREE.Vector3();
    const displacement = new THREE.Vector3();

    const triangle = new THREE.Triangle();

    let outside = 0;
    let inside = 0;
    let ambiguous = 0;
    let insufficientClearance = 0;

    let minimumSignedDistance = Infinity;
    let maximumSignedDistance = -Infinity;
    let totalSignedDistance = 0;

    const penetrationRegions = {
      lowerLeg: 0,
      knee: 0,
      thigh: 0,
      crotch: 0,
      pelvis: 0,
      waist: 0,
    };

    const penetratingVertices = [];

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

    for (
      let i = 0;
      i < garmentPosition.count;
      i++
    ) {
      point.fromBufferAttribute(
        garmentPosition,
        i
      );

      const nearest =
        bvh.closestPointToPoint(point, {});

      if (!nearest) {
        throw new Error(
          'Closest body surface unavailable'
        );
      }

      const face = nearest.faceIndex * 3;

      a.fromBufferAttribute(
        bodyPosition,
        body.index.getX(face)
      );

      b.fromBufferAttribute(
        bodyPosition,
        body.index.getX(face + 1)
      );

      c.fromBufferAttribute(
        bodyPosition,
        body.index.getX(face + 2)
      );

      triangle.set(a, b, c);

      triangle.getNormal(normal);

      displacement.subVectors(
        point,
        nearest.point
      );

      const projection =
        displacement.dot(normal);

      const signedDistance =
        projection < 0
          ? -nearest.distance
          : nearest.distance;

      minimumSignedDistance = Math.min(
        minimumSignedDistance,
        signedDistance
      );

      maximumSignedDistance = Math.max(
        maximumSignedDistance,
        signedDistance
      );

      totalSignedDistance += signedDistance;

      if (
        nearest.distance <= tolerance ||
        Math.abs(projection) <= tolerance
      ) {
        ambiguous++;

      } else if (projection < 0) {
        inside++;

        const region = classifyRegion(point.y);

        penetrationRegions[region]++;

        penetratingVertices.push({
          vertex: i,
          region,
          penetrationCm:
            nearest.distance * 100,
          position: point.toArray(),
          nearestPoint:
            nearest.point.toArray(),
          outwardNormal: normal.toArray(),
        });

      } else {
        outside++;

        if (
          nearest.distance < minimumClearance
        ) {
          insufficientClearance++;
        }
      }
    }

    penetratingVertices.sort(
      (x, y) =>
        y.penetrationCm - x.penetrationCm
    );

    return {
      sampledVertices:
        garmentPosition.count,
      outsideVertices: outside,
      insideVertices: inside,
      ambiguousVertices: ambiguous,
      insufficientClearance,
      minimumSignedDistanceCm:
        minimumSignedDistance * 100,
      maximumSignedDistanceCm:
        maximumSignedDistance * 100,
      meanSignedDistanceCm:
        totalSignedDistance /
        garmentPosition.count * 100,
      maximumPenetrationCm:
        penetratingVertices[0]?.penetrationCm ?? 0,
      penetrationRegions,
      deepestPenetrations:
        penetratingVertices.slice(0, 20),
      method: 'closest-face-normal',
      approximate: true,
      containmentValidated: false,
    };

  } finally {
    body.dispose();
  }
}
