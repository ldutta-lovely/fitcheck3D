import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  isNativeBody,
  isV3Body,
  isV3Garment,
  isNativeMorphMesh,
  collectV3Avatar,
  findNativeAttribute,
} from './garmentBinding';

import { applyBodyVisibility } from './bodyVisibility';

function createMesh(name) {
  const mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial()
  );

  mesh.name = name;

  return mesh;
}

describe('Native avatar mesh recognition', () => {
  it('recognizes the legacy V2 body', () => {
    expect(isNativeBody(
      createMesh('FitCheck_Female_V2')
    )).toBe(true);
  });

  it.each(['Female', 'Male'])(
    'recognizes the %s V3 body',
    (gender) => {
      const mesh = createMesh(`FitCheck_${gender}_V3_Body`);

      expect(isV3Body(mesh)).toBe(true);
      expect(isNativeBody(mesh)).toBe(true);
      expect(isNativeMorphMesh(mesh)).toBe(true);
    }
  );

  it.each(['Female', 'Male'])(
    'recognizes the %s garment without treating it as a body',
    (gender) => {
      const mesh = createMesh(`FitCheck_${gender}_V3_Garment`);

      expect(isV3Garment(mesh)).toBe(true);
      expect(isNativeBody(mesh)).toBe(false);
      expect(isNativeMorphMesh(mesh)).toBe(true);
    }
  );

  it('does not classify arbitrary custom meshes as native', () => {
    expect(isNativeMorphMesh(
      createMesh('CustomAvatar')
    )).toBe(false);
  });

  it('collects a matching body and garment', () => {
    const root = new THREE.Group();
    const body = createMesh('FitCheck_Female_V3_Body');
    const garment = createMesh('FitCheck_Female_V3_Garment');

    root.add(body, garment);

    expect(collectV3Avatar(root)).toEqual({
      body,
      garment,
      gender: 'female',
    });
  });

  it('rejects a missing garment', () => {
    const root = new THREE.Group();
    root.add(createMesh('FitCheck_Male_V3_Body'));

    expect(() => collectV3Avatar(root)).toThrow();
  });

  it('rejects mismatched avatar genders', () => {
    const root = new THREE.Group();

    root.add(
      createMesh('FitCheck_Male_V3_Body'),
      createMesh('FitCheck_Female_V3_Garment')
    );

    expect(() => collectV3Avatar(root)).toThrow();
  });

  it('returns null for non-V3 models', () => {
    expect(collectV3Avatar(
      new THREE.Group()
    )).toBeNull();
  });

  it('supports lowercase GLTF custom attributes', () => {
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.Float32BufferAttribute([0, 1], 1);

    geometry.setAttribute('_fitcheck_id', attribute);

    expect(findNativeAttribute(
      geometry,
      '_FITCHECK_ID'
    )).toBe(attribute);
  });
});

describe('V3 body visibility masking', () => {
  function createBody() {
    const mesh = createMesh('FitCheck_Female_V3_Body');

    mesh.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([
        0, 0, 0,
        1, 0, 0,
        0, 1, 0,
        1, 1, 0,
      ], 3)
    );

    mesh.geometry.setAttribute(
      '_fitcheck_visible',
      new THREE.Float32BufferAttribute([1, 1, 1, 0], 1)
    );

    mesh.geometry.setIndex([0, 1, 2, 1, 3, 2]);

    return mesh;
  }

  it('keeps only triangles with three visible vertices', () => {
    const mesh = createBody();

    expect(applyBodyVisibility(mesh)).toEqual({
      totalTriangles: 2,
      visibleTriangles: 1,
      hiddenTriangles: 1,
    });

    expect(Array.from(mesh.geometry.index.array))
      .toEqual([0, 1, 2]);
  });

  it('preserves the original vertex buffer', () => {
    const mesh = createBody();

    const original = Array.from(
      mesh.geometry.attributes.position.array
    );

    applyBodyVisibility(mesh);

    expect(Array.from(
      mesh.geometry.attributes.position.array
    )).toEqual(original);
  });

  it('restores the full original topology', () => {
    const mesh = createBody();

    applyBodyVisibility(mesh);
    applyBodyVisibility(mesh, false);

    expect(Array.from(mesh.geometry.index.array))
      .toEqual([0, 1, 2, 1, 3, 2]);
  });

  it('does not progressively remove additional triangles', () => {
    const mesh = createBody();

    applyBodyVisibility(mesh);

    const report = applyBodyVisibility(mesh);

    expect(report.visibleTriangles).toBe(1);
    expect(report.totalTriangles).toBe(2);
  });

  it('supports repeated mask toggling', () => {
    const mesh = createBody();

    for (let i = 0; i < 5; i++) {
      applyBodyVisibility(mesh);
      expect(mesh.geometry.index.count).toBe(3);

      applyBodyVisibility(mesh, false);
      expect(mesh.geometry.index.count).toBe(6);
    }
  });

  it('ignores non-V3 meshes', () => {
    expect(applyBodyVisibility(
      createMesh('CustomAvatar')
    )).toBeNull();
  });
});
