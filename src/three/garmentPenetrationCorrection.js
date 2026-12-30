import * as THREE from 'three';

import {
  MeshBVH,
} from 'three-mesh-bvh';

import {
  inspectSignedClearance,
} from './garmentSignedClearance';

import {
  inspectBodyGarmentCollision,
} from './garmentCollision';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

export function correctGarmentPenetration(
  bodyGeometry,
  garmentGeometry,
  {
    iterations = 8,
    targetClearance = 0.002,
    maxStep = 0.002,
    maxDisplacement = 0.012,
  } = {}
) {
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 30 ||
    !Number.isFinite(targetClearance) ||
    targetClearance <= 0 ||
    !Number.isFinite(maxStep) ||
    maxStep <= 0 ||
    !Number.isFinite(maxDisplacement) ||
    maxDisplacement < maxStep
  ) {
    throw new Error(
      'Invalid correction parameters'
    );
  }

  const body = bodyGeometry.clone();
  const original = garmentGeometry.clone();

  let best = null;

  try {
    const bodyPosition =
      body.getAttribute('position');

    const originalPosition =
      original.getAttribute('position');

    const bvh = new MeshBVH(
      body,
      { indirect: true }
    );

    function evaluate(geometry) {
      const topology =
        inspectGarmentTopology(geometry);

      const collision =
        inspectBodyGarmentCollision(
          body,
          geometry
        );

      const clearance =
        inspectSignedClearance(
          body,
          geometry,
          {
            minimumClearance:
              targetClearance,
          }
        );

      return {
        validTopology:
          isTrouserTopology(topology),
        intersectionPairs:
          collision.intersectionPairs,
        insideVertices:
          clearance.insideVertices,
        ambiguousVertices:
          clearance.ambiguousVertices,
        insufficientClearance:
          clearance.insufficientClearance,
        maximumPenetrationCm:
          clearance.maximumPenetrationCm,
      };
    }

    function better(candidate, current) {
      if (!candidate.validTopology) {
        return false;
      }

      const keys = [
        'intersectionPairs',
        'insideVertices',
        'maximumPenetrationCm',
        'ambiguousVertices',
        'insufficientClearance',
      ];

      for (const key of keys) {
        if (
          candidate[key] !== current[key]
        ) {
          return candidate[key] < current[key];
        }
      }

      return false;
    }

    best = original.clone();

    const baseline = evaluate(best);

    let bestMetrics = baseline;

    const history = [];

    const point = new THREE.Vector3();
    const initial = new THREE.Vector3();
    const target = new THREE.Vector3();
    const movement = new THREE.Vector3();
    const totalMovement = new THREE.Vector3();

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();

    const normal = new THREE.Vector3();
    const displacement = new THREE.Vector3();

    const triangle = new THREE.Triangle();

    for (
      let iteration = 1;
      iteration <= iterations;
      iteration++
    ) {
      const candidate = best.clone();

      let accepted = false;

      try {
        const position =
          candidate.getAttribute('position');

        let movedVertices = 0;

        for (
          let i = 0;
          i < position.count;
          i++
        ) {
          point.fromBufferAttribute(
            position,
            i
          );

          const nearest =
            bvh.closestPointToPoint(
              point,
              {}
            );

          if (!nearest) {
            continue;
          }

          const face =
            nearest.faceIndex * 3;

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

          if (normal.lengthSq() < 0.5) {
            continue;
          }

          displacement.subVectors(
            point,
            nearest.point
          );

          const projection =
            displacement.dot(normal);

          if (
            projection >= 0 &&
            nearest.distance >= targetClearance
          ) {
            continue;
          }

          target.copy(nearest.point)
            .addScaledVector(
              normal,
              targetClearance
            );

          movement.subVectors(
            target,
            point
          );

          if (movement.length() > maxStep) {
            movement.setLength(maxStep);
          }

          target.copy(point).add(movement);

          initial.fromBufferAttribute(
            originalPosition,
            i
          );

          totalMovement.subVectors(
            target,
            initial
          );

          if (
            totalMovement.length() >
            maxDisplacement
          ) {
            totalMovement.setLength(
              maxDisplacement
            );

            target.copy(initial)
              .add(totalMovement);
          }

          if (
            target.distanceToSquared(point) <
            1e-14
          ) {
            continue;
          }

          position.setXYZ(
            i,
            target.x,
            target.y,
            target.z
          );

          movedVertices++;
        }

        if (movedVertices === 0) {
          break;
        }

        position.needsUpdate = true;

        smoothSurfaceNormals(candidate);

        candidate.computeBoundingBox();
        candidate.computeBoundingSphere();

        const metrics = evaluate(candidate);

        accepted = better(
          metrics,
          bestMetrics
        );

        history.push({
          iteration,
          movedVertices,
          accepted,
          ...metrics,
        });

        if (!accepted) {
          break;
        }

        best.dispose();

        best = candidate;
        bestMetrics = metrics;

        if (
          metrics.intersectionPairs === 0 &&
          metrics.insideVertices === 0 &&
          metrics.ambiguousVertices === 0 &&
          metrics.insufficientClearance === 0
        ) {
          break;
        }

      } finally {
        if (!accepted) {
          candidate.dispose();
        }
      }
    }

    const finalPosition =
      best.getAttribute('position');

    let maximumMovement = 0;
    let correctedVertices = 0;

    for (
      let i = 0;
      i < finalPosition.count;
      i++
    ) {
      point.fromBufferAttribute(
        finalPosition,
        i
      );

      initial.fromBufferAttribute(
        originalPosition,
        i
      );

      const distance =
        point.distanceTo(initial);

      maximumMovement = Math.max(
        maximumMovement,
        distance
      );

      if (distance > 1e-7) {
        correctedVertices++;
      }
    }

    best.userData.penetrationCorrection = {
      baseline,
      final: bestMetrics,
      iterationsAttempted: history.length,
      acceptedIterations: history.filter(
        item => item.accepted
      ).length,
      correctedVertices,
      maximumDisplacementCm:
        maximumMovement * 100,
      history,
      containmentValidated: false,
      selfIntersectionValidated: false,
    };

    return best;

  } catch (error) {
    best?.dispose();
    throw error;

  } finally {
    body.dispose();
    original.dispose();
  }
}
