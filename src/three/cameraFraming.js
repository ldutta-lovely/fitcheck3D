import * as THREE from 'three';

export const CAMERA_PRESETS = Object.freeze({
  front: 0,
  side: Math.PI / 2,
  back: Math.PI,
  detail: Math.PI / 12,
});

export function calculateCameraFrame({
  bounds,
  aspect,
  fov = 34,
  preset = 'front',
  padding = 1.22,
}) {
  if (!bounds || bounds.isEmpty()) {
    throw new Error('Camera framing requires valid bounds');
  }

  if (
    !Number.isFinite(aspect) || aspect <= 0 ||
    !Number.isFinite(fov) || fov <= 0 || fov >= 180 ||
    !Number.isFinite(padding) || padding < 1
  ) {
    throw new Error('Invalid camera projection parameters');
  }

  if (!Object.hasOwn(CAMERA_PRESETS, preset)) {
    throw new Error(`Unknown camera preset: ${preset}`);
  }

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());

  if (
    ![size.x, size.y, size.z,
      center.x, center.y, center.z]
      .every(Number.isFinite) ||
    size.y <= 0
  ) {
    throw new Error('Invalid avatar dimensions');
  }

  const angle = CAMERA_PRESETS[preset];

  const verticalFov = THREE.MathUtils.degToRad(fov);
  const horizontalFov = 2 * Math.atan(
    Math.tan(verticalFov / 2) * aspect
  );

  const projectedWidth =
    Math.abs(Math.cos(angle)) * size.x +
    Math.abs(Math.sin(angle)) * size.z;

  const projectedDepth =
    Math.abs(Math.sin(angle)) * size.x +
    Math.abs(Math.cos(angle)) * size.z;

  const detail = preset === 'detail';

  const visibleHeight = detail
    ? size.y * 0.58
    : size.y;

  const verticalDistance =
    (visibleHeight * padding / 2) /
    Math.tan(verticalFov / 2);

  const horizontalDistance =
    (projectedWidth * padding / 2) /
    Math.tan(horizontalFov / 2);

  const distance =
    Math.max(verticalDistance, horizontalDistance) +
    projectedDepth / 2;

  const target = center.clone();

  if (detail) {
    target.y = bounds.min.y + size.y * 0.68;
  }

  const position = new THREE.Vector3(
    target.x + Math.sin(angle) * distance,
    target.y,
    target.z + Math.cos(angle) * distance
  );

  return {
    position,
    target,
    distance,
    angle,
    projectedWidth,
    projectedDepth,
  };
}
