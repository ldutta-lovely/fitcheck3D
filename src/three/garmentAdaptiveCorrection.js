import {
  correctGarmentPenetration,
} from './garmentPenetrationCorrection';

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

export function adaptGarmentCorrection(
  bodyGeometry,
  garmentGeometry
) {
  function evaluate(geometry) {
    const collision =
      inspectBodyGarmentCollision(
        bodyGeometry,
        geometry
      );

    const clearance =
      inspectSignedClearance(
        bodyGeometry,
        geometry
      );

    return {
      intersectionPairs:
        collision.intersectionPairs,
      insideVertices:
        clearance.insideVertices,
      ambiguousVertices:
        clearance.ambiguousVertices,
      insufficientClearance:
        clearance.insufficientClearance,
      validTopology:
        isTrouserTopology(
          inspectGarmentTopology(geometry)
        ),
    };
  }

  const baseline =
    evaluate(garmentGeometry);

  let best = garmentGeometry.clone();

  let bestMetrics = baseline;

  const history = [];

  const configurations = [
    {
      iterations: 16,
      targetClearance: 0.0025,
      maxStep: 0.0005,
      maxDisplacement: 0.008,
    },
    {
      iterations: 16,
      targetClearance: 0.003,
      maxStep: 0.001,
      maxDisplacement: 0.008,
    },
    {
      iterations: 16,
      targetClearance: 0.004,
      maxStep: 0.001,
      maxDisplacement: 0.010,
    },
    {
      iterations: 16,
      targetClearance: 0.005,
      maxStep: 0.0015,
      maxDisplacement: 0.012,
    },
  ];

  try {
    if (baseline.intersectionPairs > 0) {
      for (const options of configurations) {
        let candidate = null;

        try {
          candidate =
            correctGarmentPenetration(
              bodyGeometry,
              garmentGeometry,
              options
            );

          const metrics =
            evaluate(candidate);

          const safe =
            metrics.validTopology &&
            metrics.insideVertices <=
              baseline.insideVertices &&
            metrics.ambiguousVertices <=
              baseline.ambiguousVertices &&
            metrics.insufficientClearance <=
              baseline.insufficientClearance;

          const improved =
            metrics.intersectionPairs <
              bestMetrics.intersectionPairs ||
            (
              metrics.intersectionPairs ===
                bestMetrics.intersectionPairs &&
              metrics.insufficientClearance <
                bestMetrics.insufficientClearance
            );

          const accepted = safe && improved;

          history.push({
            options,
            metrics,
            accepted,
          });

          if (accepted) {
            best.dispose();

            best = candidate;
            candidate = null;

            bestMetrics = metrics;
          }

        } finally {
          candidate?.dispose();
        }
      }
    }

    best.userData.adaptiveCorrection = {
      baseline,
      final: bestMetrics,
      evaluatedCandidates: history.length,
      acceptedCandidates: history.filter(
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
