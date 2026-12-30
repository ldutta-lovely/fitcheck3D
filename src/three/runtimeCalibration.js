import { calibrateAvatar } from './bodyCalibration';

const completed = new WeakMap();

export function applyRuntimeCalibration(
  wrapper,
  avatar,
  metrics
) {
  if (
    !wrapper ||
    !avatar?.body ||
    !avatar?.garment ||
    !metrics?.measurementsCm
  ) {
    return null;
  }

  const targets = metrics.measurementsCm;

  const signature = JSON.stringify([
    targets.chest,
    targets.waist,
    targets.hip,
  ]);

  const existing = completed.get(avatar.body);

  if (existing) {
    if (
      existing.signature !== signature ||
      existing.garment !== avatar.garment ||
      existing.wrapper !== wrapper
    ) {
      throw new Error(
        'Calibration requires a freshly generated avatar'
      );
    }

    return existing.result;
  }

  const started = performance.now();

  const calibration = calibrateAvatar(
    wrapper,
    avatar,
    targets
  );

  const result = {
    ...calibration,
    durationMs: Number(
      (performance.now() - started).toFixed(2)
    ),
  };

  completed.set(avatar.body, {
    signature,
    garment: avatar.garment,
    wrapper,
    result,
  });

  return result;
}
