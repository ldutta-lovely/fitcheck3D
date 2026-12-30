/**
 * Adaptive junction selection for independent
 * trouser-leg surfaces.
 *
 * All coordinates and distances are in metres.
 */

export function measureLegRingSeparation(
  leftGeometry,
  rightGeometry,
  radialSegments = 64
) {
  if (
    !Number.isInteger(radialSegments) ||
    radialSegments < 8
  ) {
    throw new Error('Invalid radial segment count');
  }

  const left =
    leftGeometry?.getAttribute('position');

  const right =
    rightGeometry?.getAttribute('position');

  const stride = radialSegments + 1;

  if (
    !left ||
    !right ||
    left.itemSize !== 3 ||
    right.itemSize !== 3 ||
    left.count !== right.count ||
    left.count % stride !== 0
  ) {
    throw new Error('Incompatible leg geometry');
  }

  const rings = left.count / stride;

  if (rings < 2) {
    throw new Error('Insufficient leg rings');
  }

  const result = [];

  for (let row = 0; row < rings; row++) {
    const start = row * stride;

    let leftMaximumX = -Infinity;
    let rightMinimumX = Infinity;

    const y = left.getY(start);

    if (!Number.isFinite(y)) {
      throw new Error('Invalid ring height');
    }

    if (row > 0 && y <= result[row - 1].y) {
      throw new Error('Ring heights must ascend');
    }

    for (let col = 0; col < stride; col++) {
      const index = start + col;

      const coordinates = [
        left.getX(index),
        left.getY(index),
        left.getZ(index),
        right.getX(index),
        right.getY(index),
        right.getZ(index),
      ];

      if (!coordinates.every(Number.isFinite)) {
        throw new Error('Invalid leg coordinates');
      }

      if (
        Math.abs(left.getY(index) - y) > 1e-6 ||
        Math.abs(right.getY(index) - y) > 1e-6
      ) {
        throw new Error('Mismatched ring heights');
      }

      leftMaximumX = Math.max(
        leftMaximumX,
        left.getX(index)
      );

      rightMinimumX = Math.min(
        rightMinimumX,
        right.getX(index)
      );
    }

    result.push({
      row,
      y,
      leftMaximumX,
      rightMinimumX,
      gap: rightMinimumX - leftMaximumX,
    });
  }

  return result;
}

export function selectTrouserJunction(
  separation,
  {
    minimumGap = 0.005,
    minimumRetainedRings = 8,
  } = {}
) {
  if (
    !Array.isArray(separation) ||
    separation.length < 2
  ) {
    throw new Error('Invalid separation data');
  }

  if (
    !Number.isFinite(minimumGap) ||
    minimumGap < 0 ||
    !Number.isInteger(minimumRetainedRings) ||
    minimumRetainedRings < 2
  ) {
    throw new Error('Invalid junction options');
  }

  for (let i = 0; i < separation.length; i++) {
    const section = separation[i];

    if (
      section.row !== i ||
      !Number.isFinite(section.y) ||
      !Number.isFinite(section.gap) ||
      (i > 0 && section.y <= separation[i - 1].y)
    ) {
      throw new Error('Invalid separation section');
    }
  }

  const firstUnsafe = separation.findIndex(
    section => section.gap < minimumGap
  );

  const junctionIndex = firstUnsafe === -1
    ? separation.length - 1
    : firstUnsafe - 1;

  const retainedRings = junctionIndex + 1;

  if (retainedRings < minimumRetainedRings) {
    return {
      status: 'unavailable',
      reason: 'Insufficient separated leg rings',
      firstUnsafeRing:
        firstUnsafe === -1 ? null : firstUnsafe,
      retainedRings,
    };
  }

  const junction = separation[junctionIndex];

  return {
    status: 'selected',
    junctionIndex,
    junctionY: junction.y,
    junctionGap: junction.gap,
    retainedRings,
    discardedRings:
      separation.length - retainedRings,
    firstUnsafeRing:
      firstUnsafe === -1 ? null : firstUnsafe,
    minimumGap,
    reason: firstUnsafe === -1
      ? 'All sampled rings separated'
      : 'Adaptive separation boundary',
  };
}
