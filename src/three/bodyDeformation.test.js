import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  applyNativeBodyVolume,
  isNativeFitCheckAvatar,
} from './bodyDeformation';

import {
  NATIVE_MORPH_NAMES,
} from './garmentBinding';

function createAvatarMesh(name, width = 0.4) {
  const geometry = new THREE.BoxGeometry(
    width, 1.7, 0.25, 8, 40, 8
  );

  geometry.translate(0, 0.85, 0);

  const position = geometry.getAttribute('position');

  geometry.morphTargetsRelative = true;

  geometry.morphAttributes.position =
    NATIVE_MORPH_NAMES.map((name) => {
      const values = new Float32Array(position.count * 3);

      if (name === 'Weight_Heavy') {
        for (let i = 0; i < position.count; i++) {
          values[i * 3] = position.getX(i) * 0.05;
          values[i * 3 + 2] = position.getZ(i) * 0.05;
        }
      }

      const attribute = new THREE.BufferAttribute(
        values, 3
      );

      attribute.name = name;

      return attribute;
    });

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial()
  );

  mesh.name = name;

  mesh.updateMorphTargets();

  return mesh;
}

function createPair(gender = 'Female', garmentWidth = 0.44) {
  const root = new THREE.Group();

  const body = createAvatarMesh(
    `FitCheck_${gender}_V3_Body`
  );

  const garment = createAvatarMesh(
    `FitCheck_${gender}_V3_Garment`,
    garmentWidth
  );

  root.add(body, garment);

  return { root, body, garment };
}

function metrics(bmi = 21.5, radiiScale = {}) {
  return {
    bmi,
    radiiScale,
    heightCm: 170,
  };
}

function positions(mesh) {
  return Array.from(
    mesh.geometry.attributes.position.array
  );
}

function width(mesh) {
  mesh.geometry.computeBoundingBox();

  return mesh.geometry.boundingBox.max.x -
    mesh.geometry.boundingBox.min.x;
}

describe('Native body and garment deformation', () => {
  it('recognizes V3 body but excludes garments', () => {
    const { body, garment } = createPair();

    expect(isNativeFitCheckAvatar(body)).toBe(true);
    expect(isNativeFitCheckAvatar(garment)).toBe(false);
  });

  it('preserves V2 body support', () => {
    const root = new THREE.Group();

    const body = createAvatarMesh(
      'FitCheck_Female_V2'
    );

    root.add(body);

    expect(applyNativeBodyVolume(
      root, metrics(35)
    )).toBe(1);

    expect(body.userData.fitCheckVolumeBaked)
      .toBe(true);
  });

  it.each(['Female', 'Male'])(
    'bakes both %s meshes',
    (gender) => {
      const { root, body, garment } = createPair(gender);

      applyNativeBodyVolume(root, metrics(35));

      expect(body.userData.fitCheckVolumeBaked)
        .toBe(true);

      expect(garment.userData.fitCheckVolumeBaked)
        .toBe(true);
    }
  );

  it('preserves neutral geometry without active morphs', () => {
    const { root, body, garment } = createPair();

    const originalBody = positions(body);
    const originalGarment = positions(garment);

    applyNativeBodyVolume(root, metrics());

    expect(positions(body)).toEqual(originalBody);
    expect(positions(garment)).toEqual(originalGarment);
  });

  it('expands both body and garment at high BMI', () => {
    const { root, body, garment } = createPair();

    const originalBodyWidth = width(body);
    const originalGarmentWidth = width(garment);

    applyNativeBodyVolume(root, metrics(50));

    expect(width(body)).toBeGreaterThan(
      originalBodyWidth
    );

    expect(width(garment)).toBeGreaterThan(
      originalGarmentWidth
    );
  });

  it('applies the same field to identical surfaces', () => {
    const { root, body, garment } = createPair(
      'Female', 0.4
    );

    applyNativeBodyVolume(
      root,
      metrics(45, {
        waist: 1.3,
        hip: 1.2,
        chest: 1.15,
      })
    );

    expect(positions(body)).toEqual(
      positions(garment)
    );
  });

  it('bakes native morphs exactly once', () => {
    const { root, body, garment } = createPair();

    const expected = new THREE.Vector3();

    for (const mesh of [body, garment]) {
      const index =
        mesh.morphTargetDictionary.Weight_Heavy;

      mesh.morphTargetInfluences[index] = 1;
    }

    garment.getVertexPosition(0, expected);

    applyNativeBodyVolume(root, metrics());

    const actual = new THREE.Vector3()
      .fromBufferAttribute(
        garment.geometry.attributes.position, 0
      );

    expect(actual.distanceTo(expected))
      .toBeLessThan(0.000001);

    expect(body.morphTargetInfluences).toHaveLength(0);
    expect(garment.morphTargetInfluences).toHaveLength(0);
  });

  it('prevents repeated deformation of baked meshes', () => {
    const { root, body, garment } = createPair();

    applyNativeBodyVolume(root, metrics(45));

    const firstBody = positions(body);
    const firstGarment = positions(garment);

    expect(applyNativeBodyVolume(
      root, metrics(45)
    )).toBe(0);

    expect(positions(body)).toEqual(firstBody);
    expect(positions(garment)).toEqual(firstGarment);
  });

  it('preserves garment UVs and triangle indices', () => {
    const { root, garment } = createPair();

    const originalUV = Array.from(
      garment.geometry.attributes.uv.array
    );

    const originalIndex = Array.from(
      garment.geometry.index.array
    );

    applyNativeBodyVolume(root, metrics(50));

    expect(Array.from(
      garment.geometry.attributes.uv.array
    )).toEqual(originalUV);

    expect(Array.from(
      garment.geometry.index.array
    )).toEqual(originalIndex);
  });

  it.each([13, 18, 21.5, 30, 40, 50, 60])(
    'produces finite geometry at BMI %s',
    (bmi) => {
      const { root, body, garment } = createPair();

      applyNativeBodyVolume(
        root,
        metrics(bmi, {
          chest: 1.4,
          waist: 1.5,
          hip: 1.4,
          thigh: 1.3,
          arm: 1.2,
        })
      );

      for (const mesh of [body, garment]) {
        expect(positions(mesh).every(
          Number.isFinite
        )).toBe(true);

        expect(Array.from(
          mesh.geometry.attributes.normal.array
        ).every(Number.isFinite)).toBe(true);

        expect(mesh.geometry.boundingBox)
          .not.toBeNull();

        expect(mesh.geometry.boundingSphere)
          .not.toBeNull();
      }
    }
  );

  it('preserves the vertical body coordinates', () => {
    const { root, body, garment } = createPair();

    const originals = [body, garment].map(positions);

    applyNativeBodyVolume(root, metrics(50));

    [body, garment].forEach((mesh, index) => {
      const actual = positions(mesh);

      for (let i = 1; i < actual.length; i += 3) {
        expect(actual[i]).toBeCloseTo(
          originals[index][i], 6
        );
      }
    });
  });
});
