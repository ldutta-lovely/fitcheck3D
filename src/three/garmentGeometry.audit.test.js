// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { resolve } from 'node:path';

vi.mock('../utils/textures', async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    createFabricTexture: () => new THREE.Texture(),
    createFabricBumpTexture: () => new THREE.Texture(),
  };
});

import { loadAuditGlb } from '../../scripts/lib/loadAuditGlb.js';

import {
  cloneGlbScene,
  applyMorphTargets,
  normalizeGlbAvatar,
  buildShellGarmentFromModel,
} from './glbAvatar';

import {
  collectV3Avatar,
  validateV3Avatar,
} from './garmentBinding';

import { applyBodyVisibility } from './bodyVisibility';
import { computeBodyMetrics } from '../utils/bodyMath';
import { calibrateAvatar } from './bodyCalibration';
import { measureAvatarCircumferences, sliceMeshContours } from './bodyCircumference';
import { createCollisionBody, inspectBodyGarmentCollision } from './garmentCollision';
import { buildV3Outfit } from './v3Outfit';

const profiles = [
  { gender: 'female', heightCm: 160, weightKg: 62, shape: 'balanced' },
  { gender: 'female', heightCm: 155, weightKg: 80 },
  { gender: 'female', heightCm: 155, weightKg: 150 },
  { gender: 'male', heightCm: 173, weightKg: 62, shape: 'balanced' },
  { gender: 'male', heightCm: 175, weightKg: 80 },
  { gender: 'male', heightCm: 175, weightKg: 150 },
];

function getOutfit(gender) {
  return gender === 'female'
    ? {
        topItem: {
          id: 'w-kurta-1',
          slot: 'top',
          style: 'kurta',
          color: '#a43e32',
          pattern: 'cotton',
        },
        bottomItem: {
          id: 'w-palazzo-1',
          slot: 'bottom',
          style: 'palazzo',
          color: '#f4f1ea',
          pattern: 'linen',
        },
      }
    : {
        topItem: {
          id: 'm-otee-1',
          slot: 'top',
          style: 'oversized_tee',
          color: '#202020',
          pattern: 'graphic',
        },
        bottomItem: {
          id: 'm-trousers-1',
          slot: 'bottom',
          style: 'trousers',
          color: '#c8a97e',
          pattern: 'linen',
        },
      };
}

function inspectGeometry(group) {
  const report = {
    meshes: 0,
    vertices: 0,
    triangles: 0,
    invalidPositions: 0,
    invalidNormals: 0,
    invalidUVs: 0,
    missingUVs: 0,
  };

  group.traverse((mesh) => {
    if (!mesh.isMesh) return;

    report.meshes++;

    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');

    report.vertices += position.count;
    report.triangles +=
      (geometry.index?.count || position.count) / 3;

    report.invalidPositions += Array.from(position.array)
      .filter((value) => !Number.isFinite(value)).length;

    report.invalidNormals += normal
      ? Array.from(normal.array)
          .filter((value) => !Number.isFinite(value)).length
      : position.count;

    if (!uv) {
      report.missingUVs += position.count;
    } else {
      report.invalidUVs += Array.from(uv.array)
        .filter((value) => !Number.isFinite(value)).length;
    }
  });

  group.updateWorldMatrix(true, true);

  const bounds = new THREE.Box3().setFromObject(group);
  const size = bounds.getSize(new THREE.Vector3());

  return {
    ...report,
    dimensionsCm: {
      width: Number((size.x * 100).toFixed(2)),
      height: Number((size.y * 100).toFixed(2)),
      depth: Number((size.z * 100).toFixed(2)),
    },
    minimumY: bounds.min.y,
    maximumY: bounds.max.y,
  };
}

function auditLowerLegCoverage(body, garment) {
  body.updateWorldMatrix(true, false);
  garment.updateWorldMatrix(true, true);

  const position = body.geometry.getAttribute('position');
  const normal = body.geometry.getAttribute('normal');

  const bounds = new THREE.Box3().setFromObject(body);
  const height = bounds.max.y - bounds.min.y;

  const normalMatrix = new THREE.Matrix3()
    .getNormalMatrix(body.matrixWorld);

  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  raycaster.near = 0.0001;
  raycaster.far = 0.15;

  const candidates = [];

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
      .applyMatrix4(body.matrixWorld);

    const y = (point.y - bounds.min.y) / height;

    if (y >= 0.12 && y <= 0.32) {
      candidates.push(i);
    }
  }

  const stride = Math.max(
    1,
    Math.ceil(candidates.length / 160)
  );

  let samples = 0;
  let covered = 0;
  let uncovered = 0;

  const clearances = [];

  for (let i = 0; i < candidates.length; i += stride) {
    const index = candidates[i];

    point.fromBufferAttribute(position, index)
      .applyMatrix4(body.matrixWorld);

    direction.fromBufferAttribute(normal, index)
      .applyMatrix3(normalMatrix)
      .normalize();

    raycaster.set(point, direction);

    const hits = raycaster.intersectObject(
      garment,
      true
    );

    samples++;

    if (hits.length > 0) {
      covered++;
      clearances.push(hits[0].distance * 100);
    } else {
      uncovered++;
    }
  }

  return {
    samples,
    covered,
    uncovered,
    coveragePercent: samples
      ? Number((covered / samples * 100).toFixed(2))
      : null,
    minimumClearanceCm: clearances.length
      ? Number(Math.min(...clearances).toFixed(3))
      : null,
    maximumClearanceCm: clearances.length
      ? Number(Math.max(...clearances).toFixed(3))
      : null,
  };
}

function disposeScene(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse((mesh) => {
    if (!mesh.isMesh) return;

    geometries.add(mesh.geometry);

    const list = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    for (const material of list) {
      if (!material) continue;

      materials.add(material);

      for (const value of Object.values(material)) {
        if (value?.isTexture) textures.add(value);
      }
    }
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

describe('V8.2 actual garment geometry baseline', () => {
  for (const profile of profiles) {
    const id = [
      profile.gender,
      profile.heightCm,
      profile.weightKg,
    ].join('-');

    it(`audits ${id}`, async () => {
      const gltf = await loadAuditGlb(
        resolve(
          'public/models',
          `${profile.gender}.glb`
        )
      );

      const root = cloneGlbScene(gltf);
      let outfit;

      try {
        expect(validateV3Avatar(root)).toBeTruthy();

        const metrics = computeBodyMetrics({
          ...profile,
          shape: profile.shape ?? 'athletic',
        });

        applyMorphTargets(root, metrics);

        const avatar = collectV3Avatar(root);

        applyBodyVisibility(avatar.body, true);

        const wrapper = normalizeGlbAvatar(
          root,
          metrics.heightCm
        );

        const calibration = calibrateAvatar(
          wrapper,
          avatar,
          metrics.measurementsCm
        );

        expect(calibration.status).toBe('converged');

        const before = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        outfit = buildV3Outfit({
          avatar,
          wrapper,
          metrics,
          fitPref: 'regular',
          selection: {
            activeOutfitMode: 'separates',
            showBaseBody: false,
            ...getOutfit(profile.gender),
          },
          buildShell: buildShellGarmentFromModel,
        });

        expect(outfit.userData.fitCheckOutfitMode)
          .toBe('catalog');

        expect(outfit.children).toHaveLength(2);

        const bottom = outfit.children[0];
        const top = outfit.children[1];

        const bottomGeometry = inspectGeometry(bottom);
        const topGeometry = inspectGeometry(top);

        const coverage = auditLowerLegCoverage(
          avatar.body,
          bottom
        );

        const after = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        const report = {
          id,
          calibration: calibration.status,
          nativeGarmentVisible: avatar.garment.visible,
          bottomGeometry,
          topGeometry,
          lowerLegCoverage: coverage,
          measurementsPreserved:
            JSON.stringify(before) === JSON.stringify(after),
        };

        console.log(`\n===== GARMENT AUDIT: ${id} =====`);
        console.log(JSON.stringify(report, null, 2));

        for (const geometry of [
          bottomGeometry,
          topGeometry,
        ]) {
          expect(geometry.vertices).toBeGreaterThan(0);
          expect(geometry.invalidPositions).toBe(0);
          expect(geometry.invalidNormals).toBe(0);
          expect(geometry.invalidUVs).toBe(0);
          expect(geometry.missingUVs).toBe(0);
        }

        expect(coverage.samples).toBeGreaterThan(0);
        expect(coverage.uncovered).toBe(0);
        if (id === 'female-160-62') {
          const panel = top.getObjectByName('garment-panel');
          const trousers = bottom.children[0].geometry.clone();
          trousers.setIndex(Array.from(
            { length: trousers.getAttribute('position').count }, (_, index) => index,
          ));
          try {
            expect(inspectBodyGarmentCollision(trousers, panel.geometry).intersectionPairs).toBe(0);
          } finally {
            trousers.dispose();
          }
        }
        expect(after).toEqual(before);
        expect(avatar.garment.visible).toBe(false);

      } finally {
        if (outfit) disposeScene(outfit);
        disposeScene(root);
      }
    }, 60000);
  }
});

describe('Day 9 continuous skirt and dress panels', () => {
  it.each([
    ['skirt', 'bottom', 0.215, 165, 70],
    ['midi_dress', 'dress', 0.245, 165, 70],
    ['anarkali', 'dress', 0.115, 167, 94],
  ])('wraps both legs in a single %s hem', async (style, slot, hem, heightCm, weightKg) => {
    const root = cloneGlbScene(await loadAuditGlb(resolve('public/models/female.glb')));
    let garment;
    let collisionBody;
    try {
      const metrics = computeBodyMetrics({ gender: 'female', heightCm, weightKg, shape: 'balanced' });
      applyMorphTargets(root, metrics);
      const avatar = collectV3Avatar(root);
      const wrapper = normalizeGlbAvatar(root, metrics.heightCm);
      calibrateAvatar(wrapper, avatar, metrics.measurementsCm);
      garment = buildShellGarmentFromModel(wrapper, {
        id: style, slot, style, color: '#843750', pattern: 'linen',
      }, metrics);

      const panel = garment.getObjectByName('garment-panel');
      expect(panel).toBeDefined();
      const geometry = panel.geometry;
      const positions = geometry.getAttribute('position');
      const points = Array.from({ length: positions.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(positions, i));
      const hemY = hem * heightCm / 100;
      expect(geometry.boundingBox.min.y).toBeCloseTo(hemY, 5);

      const { contours, rejectedComponents } = sliceMeshContours(points, geometry.index.array, hemY + 0.009);
      expect(rejectedComponents).toBe(0);
      expect(contours).toHaveLength(1);
      expect(contours[0].minX).toBeLessThan(-0.10);
      expect(contours[0].maxX).toBeGreaterThan(0.10);

      collisionBody = createCollisionBody(wrapper, avatar.body);
      const collision = inspectBodyGarmentCollision(collisionBody, geometry);
      expect(collision.intersectionPairs).toBe(0);
    } finally {
      collisionBody?.dispose();
      if (garment) disposeScene(garment);
      disposeScene(root);
    }
  }, 30000);
});
