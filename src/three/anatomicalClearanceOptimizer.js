import {
  buildAnatomicalTrousers,
} from './anatomicalTrousersV3';

import {
  inspectBodyGarmentCollision,
} from './garmentCollision';

export function optimizeAnatomicalClearance(
  bodyGeometry,
  { style = 'trousers' } = {}
) {
  const scales = [
    0.25,
    0.50,
    0.75,
    1.00,
    1.25,
  ];

  const candidates = [];

  let bestGeometry = null;
  let best = null;

  try {
    for (const crotchScale of scales) {
      for (const pelvisScale of scales) {
        const geometry =
          buildAnatomicalTrousers(
            bodyGeometry,
            {
              style,
              crotchScale,
              pelvisScale,
            }
          );

        let retained = false;

        try {
          const metadata =
            geometry.userData.anatomicalTrousers;

          const collision =
            inspectBodyGarmentCollision(
              bodyGeometry,
              geometry
            );

          const deviation =
            Math.abs(1 - crotchScale) +
            Math.abs(1 - pelvisScale);

          const candidate = {
            crotchScale,
            pelvisScale,
            deviation,
            validTopology:
              metadata.validTrouserTopology,
            intersectionPairs:
              collision.intersectionPairs,
            nearSurfaceVertices:
              collision.nearSurfaceVertices,
            meanDistanceCm:
              collision.meanDistanceCm,
            minimumDistanceCm:
              collision.minimumDistanceCm,
            regions: collision.regions,
          };

          candidates.push(candidate);

          if (!candidate.validTopology) {
            continue;
          }

          const better =
            !best ||
            candidate.intersectionPairs <
              best.intersectionPairs ||
            (
              candidate.intersectionPairs ===
                best.intersectionPairs &&
              candidate.deviation <
                best.deviation
            );

          if (better) {
            bestGeometry?.dispose();

            bestGeometry = geometry;
            best = candidate;

            retained = true;
          }

        } finally {
          if (!retained) {
            geometry.dispose();
          }
        }
      }
    }

    if (!bestGeometry) {
      throw new Error(
        'No valid anatomical candidate found'
      );
    }

    bestGeometry.userData.clearanceOptimization = {
      evaluatedCandidates: candidates.length,
      validCandidates: candidates.filter(
        candidate => candidate.validTopology
      ).length,
      selected: best,
      candidates,
      signedClearanceValidated: false,
      selfIntersectionValidated: false,
    };

    return bestGeometry;

  } catch (error) {
    bestGeometry?.dispose();
    throw error;
  }
}
