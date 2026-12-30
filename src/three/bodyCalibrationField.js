export const CALIBRATION_REGIONS = Object.freeze([
  'chest',
  'waist',
  'hip',
]);

export const CALIBRATION_LIMITS = Object.freeze({
  minScale: 0.75,
  maxScale: 1.30,
  toleranceCm: 0.5,
});

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

function smoothstep(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function calculateRegionalScales(
  targets,
  measurements
) {
  const scales = {};

  for (const region of CALIBRATION_REGIONS) {
    const target = targets?.[region];
    const section = measurements?.[region];
    const actual = section?.circumferenceCm;

    if (
      !Number.isFinite(target) ||
      target <= 0 ||
      section?.status !== 'measured' ||
      !Number.isFinite(actual) ||
      actual <= 0
    ) {
      return null;
    }

    scales[region] = clamp(
      target / actual,
      CALIBRATION_LIMITS.minScale,
      CALIBRATION_LIMITS.maxScale
    );
  }

  return scales;
}

export function sampleCalibrationScale(y, scales) {
  const knots = [
    [0.40, 1],
    [0.53, scales.hip],
    [0.61, scales.waist],
    [0.73, scales.chest],
    [0.85, 1],
  ];

  if (y <= knots[0][0] || y >= knots.at(-1)[0]) {
    return 1;
  }

  for (let i = 1; i < knots.length; i++) {
    const [previousY, previousScale] = knots[i - 1];
    const [currentY, currentScale] = knots[i];

    if (y <= currentY) {
      const t = smoothstep(
        (y - previousY) / (currentY - previousY)
      );

      return previousScale +
        (currentScale - previousScale) * t;
    }
  }

  return 1;
}

/**
 * Smooth lateral protection for arms and hands.
 * Coordinates are normalized by body height.
 */
export function torsoInfluence(y, normalizedX) {
  const absX = Math.abs(normalizedX);

  const armBoundary =
    0.095 +
    0.055 * smoothstep(
      (y - 0.48) / (0.82 - 0.48)
    );

  const armProtection =
    1 - smoothstep(
      (absX - armBoundary) / 0.075
    );

  return clamp(armProtection, 0, 1);
}

/**
 * Apply a bounded horizontal correction.
 * The input point is not mutated.
 */
export function calibratePoint(
  point,
  frame,
  scales
) {
  const {
    minY,
    height,
    centerX,
    centerZ,
  } = frame;

  if (
    !Number.isFinite(height) ||
    height <= 0 ||
    ![
      point.x,
      point.y,
      point.z,
      minY,
      centerX,
      centerZ,
    ].every(Number.isFinite)
  ) {
    throw new Error(
      'Invalid calibration coordinates'
    );
  }

  const y = (point.y - minY) / height;

  const normalizedX =
    (point.x - centerX) / height;

  const regionalScale =
    sampleCalibrationScale(y, scales);

  const influence =
    torsoInfluence(y, normalizedX);

  const scale =
    1 + (regionalScale - 1) * influence;

  return {
    x: centerX +
      (point.x - centerX) * scale,

    y: point.y,

    z: centerZ +
      (point.z - centerZ) * scale,
  };
}
