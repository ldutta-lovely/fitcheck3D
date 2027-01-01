// @vitest-environment node

import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { Box3 } from 'three';
import { loadAuditGlb } from '../../scripts/lib/loadAuditGlb.js';
import { computeBodyMetrics } from '../utils/bodyMath';
import { measureAvatarCircumferences } from './bodyCircumference';
import { applyMorphTargets, cloneGlbScene, normalizeGlbAvatar } from './glbAvatar';
import { collectV3Avatar, validateV3Avatar } from './garmentBinding';

const regionalBands = {
  Bust_Expand: [0.64, 0.85],
  Waist_Size: [0.53, 0.76],
  Hips_Expand: [0.43, 0.62],
  Belly_Expand: [0.50, 0.68],
};
const shapeKeys = [
  'Weight_Heavy',
  'Skinny_Slim',
  'Muscle_Defined',
  ...Object.keys(regionalBands),
];

function regionalDisplacement(positions, deltas, band) {
  const { min, max } = new Box3().setFromBufferAttribute(positions);
  let overall = 0;
  let inBand = 0;
  for (let index = 0; index < deltas.count; index++) {
    const distance = Math.hypot(deltas.getX(index), deltas.getY(index), deltas.getZ(index));
    const heightFraction = (positions.getY(index) - min.y) / (max.y - min.y);
    overall += distance;
    if (heightFraction >= band[0] && heightFraction <= band[1]) {
      inBand += distance;
    }
  }
  return inBand / overall;
}

function fitProfile(gltf, profile) {
  const root = cloneGlbScene(gltf);
  try {
    const metrics = computeBodyMetrics(profile);
    const matched = applyMorphTargets(root, metrics);
    expect(matched).toEqual(expect.arrayContaining(shapeKeys));

    const { body, garment } = collectV3Avatar(root);
    expect(body.userData.fitCheckVolumeBaked).toBe(true);
    expect(garment.userData.fitCheckVolumeBaked).toBe(true);
    const wrapper = normalizeGlbAvatar(root, metrics.heightCm);
    const report = measureAvatarCircumferences(wrapper, body);

    expect(report.heightCm).toBeCloseTo(profile.heightCm, 1);
    for (const region of ['chest', 'waist', 'hip']) {
      expect(report.measurements[region].status).toBe('measured');
      expect(report.measurements[region].circumferenceCm).toBeGreaterThan(0);
    }

    return {
      measurements: report.measurements,
      garmentPositions: garment.geometry.getAttribute('position').array,
    };
  } finally {
    root.traverse(object => {
      if (object.isMesh) object.geometry.dispose();
    });
  }
}

describe.each(['female', 'male'])('Day 6 %s avatar export', gender => {
  let gltf;
  let sourceAvatar;

  beforeAll(async () => {
    gltf = await loadAuditGlb(resolve('public/models', gender + '.glb'));
    sourceAvatar = validateV3Avatar(gltf.scene);
  });

  it('contains seven effective shape keys on the body and fitted base garment', () => {
    expect(sourceAvatar.gender).toBe(gender);
    for (const mesh of [sourceAvatar.body, sourceAvatar.garment]) {
      expect(Object.keys(mesh.morphTargetDictionary).sort()).toEqual([...shapeKeys].sort());
      for (const name of shapeKeys) {
        const deltas = mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary[name]];
        expect(deltas.array.every(Number.isFinite), name).toBe(true);
        expect(deltas.array.some(value => Math.abs(value) > 0.001), name).toBe(true);
      }
    }

    const { geometry, morphTargetDictionary } = sourceAvatar.body;
    for (const [name, band] of Object.entries(regionalBands)) {
      const deltas = geometry.morphAttributes.position[morphTargetDictionary[name]];
      expect(regionalDisplacement(geometry.attributes.position, deltas, band), name)
        .toBeGreaterThan(0.9);
    }
  });

  it('changes body circumferences and base clothing when weight changes at the same height', () => {
    const profile = { gender, heightCm: gender === 'female' ? 162 : 173, shape: 'athletic' };
    const leaner = fitProfile(gltf, { ...profile, weightKg: 49 });
    const fuller = fitProfile(gltf, { ...profile, weightKg: 92 });

    for (const region of ['chest', 'waist', 'hip']) {
      expect(fuller.measurements[region].circumferenceCm, region)
        .toBeGreaterThan(leaner.measurements[region].circumferenceCm);
    }
    expect(fuller.garmentPositions).toHaveLength(leaner.garmentPositions.length);
    expect(fuller.garmentPositions.some((value, index) =>
      Math.abs(value - leaner.garmentPositions[index]) > 0.01)).toBe(true);

    // Subsequent shopper profiles start with the original, unbaked model.
    expect(validateV3Avatar(gltf.scene).body).toBe(sourceAvatar.body);
  });
});
