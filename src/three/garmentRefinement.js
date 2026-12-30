import {
  subdivideIntersectingFaces,
} from './garmentLocalSubdivision';

import {
  inspectIntersectingTriangles,
} from './garmentTriangleDiagnostics';

import {
  correctGarmentPenetration,
} from './garmentPenetrationCorrection';

import {
  inspectSignedClearance,
} from './garmentSignedClearance';

export function refineGarmentIntersections(
  bodyGeometry,
  garmentGeometry,
  { rounds = 3 } = {}
) {
  if (
    !Number.isInteger(rounds) ||
    rounds < 1 ||
    rounds > 5
  ) {
    throw new Error('Invalid refinement rounds');
  }

  let best = garmentGeometry.clone();

  try {
    let diagnostics =
      inspectIntersectingTriangles(
        bodyGeometry,
        best
      );

    let clearance =
      inspectSignedClearance(
        bodyGeometry,
        best
      );

    const baseline = {
      intersectionPairs:
        diagnostics.intersectionPairs,
      affectedTriangles:
        diagnostics.affectedTriangles,
      insideVertices:
        clearance.insideVertices,
      ambiguousVertices:
        clearance.ambiguousVertices,
      insufficientClearance:
        clearance.insufficientClearance,
    };

    const history = [];

    for (
      let round = 1;
      round <= rounds;
      round++
    ) {
      if (
        diagnostics.intersectionPairs === 0
      ) {
        break;
      }

      const refined =
        subdivideIntersectingFaces(
          best,
          diagnostics.triangles.map(
            item => item.faceIndex
          )
        );

      let candidate = null;

      try {
        candidate =
          correctGarmentPenetration(
            bodyGeometry,
            refined,
            {
              iterations: 10,
              targetClearance: 0.002,
              maxStep: 0.0015,
              maxDisplacement: 0.006,
            }
          );

        const nextDiagnostics =
          inspectIntersectingTriangles(
            bodyGeometry,
            candidate
          );

        const nextClearance =
          inspectSignedClearance(
            bodyGeometry,
            candidate
          );

        const accepted =
          nextDiagnostics.intersectionPairs <
            diagnostics.intersectionPairs &&
          nextClearance.insideVertices <=
            clearance.insideVertices &&
          nextClearance.ambiguousVertices <=
            clearance.ambiguousVertices;

        history.push({
          round,
          accepted,
          subdivision:
            refined.userData.localSubdivision,
          intersectionPairs:
            nextDiagnostics.intersectionPairs,
          affectedTriangles:
            nextDiagnostics.affectedTriangles,
          insideVertices:
            nextClearance.insideVertices,
          ambiguousVertices:
            nextClearance.ambiguousVertices,
          insufficientClearance:
            nextClearance.insufficientClearance,
        });

        if (!accepted) {
          break;
        }

        best.dispose();

        best = candidate;
        candidate = null;

        diagnostics = nextDiagnostics;
        clearance = nextClearance;

      } finally {
        refined.dispose();
        candidate?.dispose();
      }
    }

    best.userData.refinement = {
      baseline,
      final: {
        intersectionPairs:
          diagnostics.intersectionPairs,
        affectedTriangles:
          diagnostics.affectedTriangles,
        insideVertices:
          clearance.insideVertices,
        ambiguousVertices:
          clearance.ambiguousVertices,
        insufficientClearance:
          clearance.insufficientClearance,
      },
      roundsAttempted: history.length,
      acceptedRounds: history.filter(
        item => item.accepted
      ).length,
      history,
      containmentValidated: false,
      selfIntersectionValidated: false,
    };

    return best;

  } catch (error) {
    best.dispose();
    throw error;
  }
}
