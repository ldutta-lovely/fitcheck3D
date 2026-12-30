import {
  CALIBRATION_REGIONS,
  CALIBRATION_LIMITS,
  calculateRegionalScales,
} from './bodyCalibrationField';

import {
  prepareSharedCalibration,
} from './bodyCalibrationGeometry';

import {
  beginCalibrationTransaction,
} from './bodyCalibrationTransaction';

import {
  measureAvatarCircumferences,
} from './bodyCircumference';

export const CALIBRATION_OPTIONS = Object.freeze({
  maxIterations: 5,
  minimumImprovementCm: 0.05,
  maximumDisplacementCm: 8,
});

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

export function evaluateCalibrationError(
  targets,
  report
) {
  const errors = {};

  for (const region of CALIBRATION_REGIONS) {
    const target = targets?.[region];
    const section = report?.measurements?.[region];
    const actual = section?.circumferenceCm;

    if (
      !Number.isFinite(target) ||
      target <= 0 ||
      section?.status !== 'measured' ||
      section.rejectedComponents !== 0 ||
      !Number.isFinite(actual) ||
      actual <= 0
    ) {
      return null;
    }

    errors[region] = actual - target;
  }

  const absolute = Object.values(errors)
    .map(Math.abs);

  return {
    errors,

    meanAbsoluteError:
      absolute.reduce(
        (sum, value) => sum + value,
        0
      ) / absolute.length,

    maximumAbsoluteError:
      Math.max(...absolute),
  };
}

export function calibrateAvatar(
  wrapper,
  avatar,
  targets
) {
  const baseline = measureAvatarCircumferences(
    wrapper,
    avatar.body
  );

  const initialError = evaluateCalibrationError(
    targets,
    baseline
  );

  if (!initialError) {
    return {
      status: 'unavailable',
      iterations: 0,
      baseline,
      final: baseline,
      reason: 'Invalid baseline measurements',
    };
  }

  let currentReport = baseline;
  let currentError = initialError;

  let cumulative = {
    chest: 1,
    waist: 1,
    hip: 1,
  };

  let accepted = 0;
  let reason = 'Iteration limit reached';

  const history = [];

  // Preserve accepted transactions so a later
  // displacement-limit violation can restore V7.
  const transactions = [];

  let totalDisplacement = 0;

  for (
    let iteration = 0;
    iteration < CALIBRATION_OPTIONS.maxIterations;
    iteration++
  ) {
    if (
      currentError.maximumAbsoluteError <=
      CALIBRATION_LIMITS.toleranceCm
    ) {
      reason = 'Tolerance reached';
      break;
    }

    const requested = calculateRegionalScales(
      targets,
      currentReport.measurements
    );

    if (!requested) {
      reason = 'Invalid correction factors';
      break;
    }

    const scales = {};
    const nextCumulative = {};

    for (const region of CALIBRATION_REGIONS) {
      nextCumulative[region] = clamp(
        cumulative[region] * requested[region],
        CALIBRATION_LIMITS.minScale,
        CALIBRATION_LIMITS.maxScale
      );

      scales[region] =
        nextCumulative[region] /
        cumulative[region];
    }

    let transaction = null;

    try {
      const candidate = prepareSharedCalibration(
        wrapper,
        avatar,
        scales
      );

      const displacement = Math.max(
        candidate.body.maximumDisplacementCm,
        candidate.garment.maximumDisplacementCm
      );

      if (
        totalDisplacement + displacement >
        CALIBRATION_OPTIONS.maximumDisplacementCm
      ) {
        reason = 'Displacement limit reached';
        break;
      }

      transaction = beginCalibrationTransaction(
        avatar,
        candidate
      );

      const report = measureAvatarCircumferences(
        wrapper,
        avatar.body
      );

      const error = evaluateCalibrationError(
        targets,
        report
      );

      if (!error) {
        transaction.rollback();
        reason = 'Invalid calibrated measurements';
        break;
      }

      const improvement =
        currentError.meanAbsoluteError -
        error.meanAbsoluteError;

      if (
        improvement <
        CALIBRATION_OPTIONS.minimumImprovementCm
      ) {
        transaction.rollback();
        reason = 'Insufficient improvement';
        break;
      }

      transactions.push(transaction);

      cumulative = nextCumulative;
      currentReport = report;
      currentError = error;
      totalDisplacement += displacement;

      accepted++;

      history.push({
        iteration: iteration + 1,
        scales: { ...scales },
        cumulative: { ...cumulative },
        improvementCm: improvement,
        meanAbsoluteError:
          error.meanAbsoluteError,
        maximumAbsoluteError:
          error.maximumAbsoluteError,
        displacementCm: displacement,
      });
    } catch (error) {
      transaction?.rollback();

      reason = error instanceof Error
        ? error.message
        : 'Calibration failed';

      break;
    }
  }

  for (const transaction of transactions) {
    transaction.commit();
  }

  const converged =
    currentError.maximumAbsoluteError <=
    CALIBRATION_LIMITS.toleranceCm;

  return {
    status: converged
      ? 'converged'
      : accepted > 0
        ? 'improved'
        : 'unchanged',

    iterations: accepted,

    baseline,
    final: currentReport,

    initialError,
    finalError: currentError,

    cumulativeScales: cumulative,
    totalDisplacementCm: totalDisplacement,

    history,

    reason: converged
      ? 'Tolerance reached'
      : reason,
  };
}
