import * as THREE from 'three';

import {
  calibratePoint,
  CALIBRATION_REGIONS,
  CALIBRATION_LIMITS,
} from './bodyCalibrationField';

export function createCalibrationFrame(wrapper, body) {
  wrapper.updateWorldMatrix(true, true);

  const matrix = wrapper.matrixWorld
    .clone()
    .invert()
    .multiply(body.matrixWorld);

  const position = body.geometry.getAttribute('position');

  if (!position || position.count === 0) {
    throw new Error('Missing body positions');
  }

  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    point.applyMatrix4(matrix);

    if (![point.x, point.y, point.z].every(Number.isFinite)) {
      throw new Error('Invalid body coordinates');
    }

    bounds.expandByPoint(point);
  }

  const height = bounds.max.y - bounds.min.y;

  if (!Number.isFinite(height) || height < 0.01) {
    throw new Error('Invalid calibration frame');
  }

  return {
    minY: bounds.min.y,
    height,
    centerX: (bounds.min.x + bounds.max.x) / 2,
    centerZ: (bounds.min.z + bounds.max.z) / 2,
  };
}

export function prepareCalibratedPositions(
  wrapper,
  mesh,
  frame,
  scales
) {
  for (const region of CALIBRATION_REGIONS) {
    const scale = scales?.[region];

    if (
      !Number.isFinite(scale) ||
      scale < CALIBRATION_LIMITS.minScale ||
      scale > CALIBRATION_LIMITS.maxScale
    ) {
      throw new Error(`Invalid calibration scale: ${region}`);
    }
  }

  if (!mesh.userData.fitCheckVolumeBaked) {
    throw new Error('Calibration requires baked geometry');
  }

  wrapper.updateWorldMatrix(true, true);

  const matrix = wrapper.matrixWorld
    .clone()
    .invert()
    .multiply(mesh.matrixWorld);

  if (Math.abs(matrix.determinant()) < 1e-12) {
    throw new Error('Invalid mesh transformation');
  }

  const inverse = matrix.clone().invert();

  const position = mesh.geometry.getAttribute('position');

  if (!position || position.count === 0) {
    throw new Error('Missing mesh positions');
  }

  const result = position.clone();
  const point = new THREE.Vector3();

  let maximumDisplacement = 0;
  let movedVertices = 0;

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    point.applyMatrix4(matrix);

    const corrected = calibratePoint(
      point,
      frame,
      scales
    );

    const displacement = Math.hypot(
      corrected.x - point.x,
      corrected.y - point.y,
      corrected.z - point.z
    );

    maximumDisplacement = Math.max(
      maximumDisplacement,
      displacement
    );

    if (displacement > 1e-7) {
      movedVertices++;
    }

    point.set(
      corrected.x,
      corrected.y,
      corrected.z
    );

    point.applyMatrix4(inverse);

    if (![point.x, point.y, point.z].every(Number.isFinite)) {
      throw new Error('Non-finite calibrated position');
    }

    result.setXYZ(i, point.x, point.y, point.z);
  }

  return {
    position: result,
    vertexCount: position.count,
    movedVertices,
    maximumDisplacementCm: maximumDisplacement * 100,
  };
}

export function prepareSharedCalibration(
  wrapper,
  avatar,
  scales
) {
  if (
    !avatar?.body ||
    !avatar?.garment ||
    avatar.body === avatar.garment
  ) {
    throw new Error('Missing body–garment pair');
  }

  const frame = createCalibrationFrame(
    wrapper,
    avatar.body
  );

  const independentGarments = [];

  wrapper.traverse((mesh) => {
    if (!mesh.isMesh) return;
    if (!mesh.userData.fitCheckIndependentGarment) return;

    independentGarments.push({
      mesh,
      candidate: prepareCalibratedPositions(
        wrapper,
        mesh,
        frame,
        scales
      ),
    });
  });

  return {
    frame,
    independentGarments,
    scales: { ...scales },

    body: prepareCalibratedPositions(
      wrapper,
      avatar.body,
      frame,
      scales
    ),

    garment: prepareCalibratedPositions(
      wrapper,
      avatar.garment,
      frame,
      scales
    ),
  };
}
