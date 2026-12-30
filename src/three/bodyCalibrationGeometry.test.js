import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  createCalibrationFrame,
  prepareCalibratedPositions,
  prepareSharedCalibration,
} from './bodyCalibrationGeometry';

const scales = {
  chest: 1.2,
  waist: 0.9,
  hip: 1.1,
};

function createMesh() {
  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0, 0, 0,
      0, 1, 0,
      0.08, 0.73, 0.1,
      -0.08, 0.73, -0.1,
      0.35, 0.73, 0,
      0.08, 0.61, 0.1,
      0.08, 0.53, 0.1,
    ], 3)
  );

  geometry.setIndex([
    0, 2, 3,
    1, 2, 3,
  ]);

  const mesh = new THREE.Mesh(geometry);

  mesh.userData.fitCheckVolumeBaked = true;

  return mesh;
}

function createAvatar() {
  const wrapper = new THREE.Group();

  const body = createMesh();
  const garment = createMesh();

  wrapper.add(body, garment);
  wrapper.updateMatrixWorld(true);

  return {
    wrapper,
    avatar: { body, garment },
  };
}

describe('V8 shared geometry calibration', () => {
  it('creates a valid body frame', () => {
    const { wrapper, avatar } = createAvatar();

    const frame = createCalibrationFrame(
      wrapper, avatar.body
    );

    expect(frame.height).toBeCloseTo(1);
    expect(frame.minY).toBeCloseTo(0);
  });

  it('preserves the original position buffer', () => {
    const { wrapper, avatar } = createAvatar();

    const position = avatar.body.geometry
      .getAttribute('position');

    const original = Array.from(position.array);

    prepareSharedCalibration(
      wrapper, avatar, scales
    );

    expect(
      Array.from(position.array)
    ).toEqual(original);
  });

  it('preserves vertex counts', () => {
    const { wrapper, avatar } = createAvatar();

    const result = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    expect(result.body.vertexCount).toBe(7);
    expect(result.garment.vertexCount).toBe(7);
  });

  it('preserves all vertical coordinates', () => {
    const { wrapper, avatar } = createAvatar();

    const result = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    const original = avatar.body.geometry
      .getAttribute('position');

    for (let i = 0; i < original.count; i++) {
      expect(
        result.body.position.getY(i)
      ).toBeCloseTo(original.getY(i), 6);
    }
  });

  it('uses the same field for body and garment', () => {
    const { wrapper, avatar } = createAvatar();

    const result = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    expect(
      Array.from(result.body.position.array)
    ).toEqual(
      Array.from(result.garment.position.array)
    );
  });

  it('produces finite calibrated coordinates', () => {
    const { wrapper, avatar } = createAvatar();

    const result = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    expect(
      Array.from(result.body.position.array)
        .every(Number.isFinite)
    ).toBe(true);

    expect(result.body.movedVertices)
      .toBeGreaterThan(0);
  });

  it('preserves original triangle indices', () => {
    const { wrapper, avatar } = createAvatar();

    const index = avatar.body.geometry.index;
    const original = Array.from(index.array);

    prepareSharedCalibration(
      wrapper, avatar, scales
    );

    expect(avatar.body.geometry.index).toBe(index);

    expect(
      Array.from(index.array)
    ).toEqual(original);
  });

  it('is independent of wrapper transformations', () => {
    const { wrapper, avatar } = createAvatar();

    const baseline = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    wrapper.position.set(2, 3, -1);
    wrapper.rotation.set(0.2, 0.4, 0.1);
    wrapper.scale.set(1.2, 0.9, 1.1);

    const transformed = prepareSharedCalibration(
      wrapper, avatar, scales
    );

    for (
      let i = 0;
      i < baseline.body.position.array.length;
      i++
    ) {
      expect(
        transformed.body.position.array[i]
      ).toBeCloseTo(
        baseline.body.position.array[i], 6
      );
    }
  });

  it('rejects unbaked geometry', () => {
    const { wrapper, avatar } = createAvatar();

    avatar.body.userData.fitCheckVolumeBaked = false;

    const frame = createCalibrationFrame(
      wrapper, avatar.body
    );

    expect(() => prepareCalibratedPositions(
      wrapper, avatar.body, frame, scales
    )).toThrow();
  });

  it('rejects a missing garment', () => {
    const { wrapper, avatar } = createAvatar();

    expect(() => prepareSharedCalibration(
      wrapper,
      { body: avatar.body },
      scales
    )).toThrow();
  });

  it('rejects excessive correction factors', () => {
    const { wrapper, avatar } = createAvatar();

    expect(() => prepareSharedCalibration(
      wrapper,
      avatar,
      { ...scales, chest: 1.5 }
    )).toThrow();
  });
});
