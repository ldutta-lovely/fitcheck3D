import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  prepareSharedCalibration,
} from './bodyCalibrationGeometry';

import {
  beginCalibrationTransaction,
} from './bodyCalibrationTransaction';

const scales = {
  chest: 1.2,
  waist: 0.9,
  hip: 1.1,
};

function createAvatar() {
  const wrapper = new THREE.Group();

  function createMesh(name) {
    const geometry = new THREE.CylinderGeometry(
      0.12,
      0.12,
      1,
      32,
      40
    );

    geometry.translate(0, 0.5, 0);

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry);

    mesh.name = name;
    mesh.userData.fitCheckVolumeBaked = true;

    return mesh;
  }

  const body = createMesh(
    'FitCheck_Female_V3_Body'
  );

  const garment = createMesh(
    'FitCheck_Female_V3_Garment'
  );

  wrapper.add(body, garment);
  wrapper.updateMatrixWorld(true);

  const avatar = { body, garment };

  const candidate = prepareSharedCalibration(
    wrapper,
    avatar,
    scales
  );

  return { wrapper, avatar, candidate };
}

describe('V8 calibration transactions', () => {
  it('applies calibrated body positions', () => {
    const { avatar, candidate } = createAvatar();

    const original =
      avatar.body.geometry.getAttribute('position');

    beginCalibrationTransaction(avatar, candidate);

    const current =
      avatar.body.geometry.getAttribute('position');

    expect(current).not.toBe(original);

    expect(Array.from(current.array)).toEqual(
      Array.from(candidate.body.position.array)
    );
  });

  it('applies calibrated garment positions', () => {
    const { avatar, candidate } = createAvatar();

    beginCalibrationTransaction(avatar, candidate);

    expect(Array.from(
      avatar.garment.geometry
        .getAttribute('position').array
    )).toEqual(
      Array.from(candidate.garment.position.array)
    );
  });

  it('reconstructs finite surface normals', () => {
    const { avatar, candidate } = createAvatar();

    beginCalibrationTransaction(avatar, candidate);

    for (const mesh of [
      avatar.body,
      avatar.garment,
    ]) {
      const normal =
        mesh.geometry.getAttribute('normal');

      expect(normal).toBeDefined();

      expect(
        Array.from(normal.array)
          .every(Number.isFinite)
      ).toBe(true);
    }
  });

  it('preserves geometry and index identity', () => {
    const { avatar, candidate } = createAvatar();

    const geometry = avatar.body.geometry;
    const index = geometry.index;

    beginCalibrationTransaction(avatar, candidate);

    expect(avatar.body.geometry).toBe(geometry);
    expect(geometry.index).toBe(index);
  });

  it('preserves UV attributes', () => {
    const { avatar, candidate } = createAvatar();

    const uv = avatar.body.geometry
      .getAttribute('uv');

    beginCalibrationTransaction(avatar, candidate);

    expect(
      avatar.body.geometry.getAttribute('uv')
    ).toBe(uv);
  });

  it('recalculates bounding volumes', () => {
    const { avatar, candidate } = createAvatar();

    const original =
      avatar.body.geometry.boundingBox;

    beginCalibrationTransaction(avatar, candidate);

    expect(
      avatar.body.geometry.boundingBox
    ).not.toBe(original);

    expect(
      avatar.body.geometry.boundingSphere.radius
    ).toBeGreaterThan(0);
  });

  it('restores both meshes during rollback', () => {
    const { avatar, candidate } = createAvatar();

    const originalBody = avatar.body.geometry
      .getAttribute('position');

    const originalGarment = avatar.garment.geometry
      .getAttribute('position');

    const transaction =
      beginCalibrationTransaction(avatar, candidate);

    expect(transaction.rollback()).toBe(true);

    expect(
      avatar.body.geometry.getAttribute('position')
    ).toBe(originalBody);

    expect(
      avatar.garment.geometry.getAttribute('position')
    ).toBe(originalGarment);

    expect(transaction.state).toBe('rolled-back');
  });

  it('restores normals and bounding volumes', () => {
    const { avatar, candidate } = createAvatar();

    const geometry = avatar.body.geometry;

    const normal = geometry.getAttribute('normal');
    const box = geometry.boundingBox;
    const sphere = geometry.boundingSphere;

    const transaction =
      beginCalibrationTransaction(avatar, candidate);

    transaction.rollback();

    expect(
      geometry.getAttribute('normal')
    ).toBe(normal);

    expect(geometry.boundingBox).toBe(box);
    expect(geometry.boundingSphere).toBe(sphere);
  });

  it('accepts a successful transaction', () => {
    const { avatar, candidate } = createAvatar();

    const transaction =
      beginCalibrationTransaction(avatar, candidate);

    expect(transaction.commit()).toBe(true);
    expect(transaction.state).toBe('committed');
    expect(transaction.rollback()).toBe(false);
  });

  it('rejects repeated rollback', () => {
    const { avatar, candidate } = createAvatar();

    const transaction =
      beginCalibrationTransaction(avatar, candidate);

    expect(transaction.rollback()).toBe(true);
    expect(transaction.rollback()).toBe(false);
    expect(transaction.commit()).toBe(false);
  });

  it('rejects invalid garment candidates atomically', () => {
    const { avatar, candidate } = createAvatar();

    const original = avatar.body.geometry
      .getAttribute('position');

    candidate.garment.position.setX(0, NaN);

    expect(() =>
      beginCalibrationTransaction(avatar, candidate)
    ).toThrow();

    expect(
      avatar.body.geometry.getAttribute('position')
    ).toBe(original);
  });

  it('rejects mismatched vertex counts', () => {
    const { avatar, candidate } = createAvatar();

    candidate.body.position =
      new THREE.Float32BufferAttribute(
        [0, 0, 0],
        3
      );

    expect(() =>
      beginCalibrationTransaction(avatar, candidate)
    ).toThrow();
  });
});
