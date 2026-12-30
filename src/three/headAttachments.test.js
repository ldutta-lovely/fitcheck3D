import { describe, it, expect } from 'vitest';
import * as THREE from 'three';

import {
  getFitCheckHeadPart,
  applySkinToneToGlb,
} from './glbAvatar';

const HEAD_NAMES = [
  'FitCheck_Hair',
  'FitCheck_Eyebrows',
  'FitCheck_Eye_L',
  'FitCheck_Eye_R',
];

function createMesh(name) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: '#34251c',
    }),
  );

  mesh.name = name;
  return mesh;
}

describe('Day 7 head attachments', () => {
  it.each(HEAD_NAMES)('recognizes %s', (name) => {
    expect(getFitCheckHeadPart(createMesh(name)))
      .not.toBeNull();
  });

  it('recognizes nested attachment meshes', () => {
    const parent = new THREE.Group();
    parent.name = 'FitCheck_Hair';

    const child = createMesh('Primitive_0');
    parent.add(child);

    expect(getFitCheckHeadPart(child)).toBe('hair');
  });

  it('does not classify body or garment as head parts', () => {
    for (const name of [
      'FitCheck_Female_V3_Body',
      'FitCheck_Male_V3_Garment',
    ]) {
      expect(getFitCheckHeadPart(createMesh(name)))
        .toBeNull();
    }
  });

  it.each(HEAD_NAMES)(
    'preserves material and texture for %s',
    (name) => {
      const root = new THREE.Group();
      const mesh = createMesh(name);
      const original = mesh.material;
      const texture = new THREE.Texture();

      original.map = texture;
      root.add(mesh);

      for (const hex of ['#ffe0bd', '#54301f']) {
        applySkinToneToGlb(root, { hex });

        expect(mesh.material.color.getHex())
          .toBe(original.color.getHex());

        expect(mesh.material.map).toBe(texture);
        expect(mesh.material).not.toBe(original);
      }
    },
  );

  it('preserves translucent comparison mode', () => {
    const root = new THREE.Group();

    for (const name of HEAD_NAMES) {
      root.add(createMesh(name));
    }

    applySkinToneToGlb(root, { hex: '#ffe0bd' }, true);

    root.traverse((mesh) => {
      if (!mesh.isMesh) return;

      expect(mesh.material.transparent).toBe(true);
      expect(mesh.material.opacity).toBeCloseTo(0.28);
      expect(mesh.material.depthWrite).toBe(false);
    });
  });
});
