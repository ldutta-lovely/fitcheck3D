// @vitest-environment node

import { readFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { parseGlbChunks } from '../../scripts/lib/loadAuditGlb.js';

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

const ATTACHMENT_TARGETS = [
  'Weight_Heavy',
  'Skinny_Slim',
  'Muscle_Defined',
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
      original.alphaTest = 0.5;
      root.add(mesh);

      for (const hex of ['#ffe0bd', '#54301f']) {
        applySkinToneToGlb(root, { hex });

        expect(mesh.material.color.getHex())
          .toBe(original.color.getHex());

        expect(mesh.material.map).toBe(texture);
        expect(mesh.material.alphaTest).toBe(original.alphaTest);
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

describe('Day 7 shipped avatar exports', () => {
  it.each([
    ['Female', 'bob01_diffuse'],
    ['Male', 'short02_diffuse'],
  ])('ships %s head meshes with dedicated textured materials', async (gender, hairTexture) => {
    const asset = await readFile(new URL(
      `../../public/models/${gender.toLowerCase()}.glb`,
      import.meta.url,
    ));
    const { document, binary } = parseGlbChunks(asset);
    const body = document.nodes.find(node => node.name === `FitCheck_${gender}_V3_Body`);
    const bodyMaterials = document.meshes[body.mesh].primitives.map(primitive => primitive.material);
    const headMaterials = [
      [hairTexture, 'BLEND'],
      ['eyebrow001', 'BLEND'],
      ['brown_eye', 'MASK'],
      ['brown_eye', 'MASK'],
    ];

    for (const [index, name] of HEAD_NAMES.entries()) {
      const [textureName, alphaMode] = headMaterials[index];
      const nodes = document.nodes.filter(node => node.name === name);
      expect(nodes, name).toHaveLength(1);
      const mesh = document.meshes[nodes[0].mesh];
      expect(mesh.extras.targetNames, name).toEqual(ATTACHMENT_TARGETS);
      expect(mesh.primitives, name).not.toHaveLength(0);

      for (const primitive of mesh.primitives) {
        const { material, attributes, targets } = primitive;
        expect(document.accessors[attributes.POSITION].count, name).toBeGreaterThan(0);
        expect(targets, name).toHaveLength(ATTACHMENT_TARGETS.length);
        expect(bodyMaterials, name).not.toContain(material);
        const materialConfig = document.materials[material];
        expect(materialConfig.alphaMode, name).toBe(alphaMode);
        const colorTexture = materialConfig.pbrMetallicRoughness.baseColorTexture;
        const image = document.images[document.textures[colorTexture.index].source];
        expect(image.name, name).toBe(textureName);
        const { byteOffset = 0, byteLength } = document.bufferViews[image.bufferView];
        expect(byteLength, name).toBeGreaterThan(0);
        expect(byteOffset + byteLength, name).toBeLessThanOrEqual(binary.length);
      }
    }
  });
});
