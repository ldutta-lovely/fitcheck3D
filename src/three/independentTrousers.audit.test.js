// @vitest-environment node

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolve } from 'node:path';

import {
  loadAuditGlb,
} from '../../scripts/lib/loadAuditGlb.js';

import {
  cloneGlbScene,
  applyMorphTargets,
  normalizeGlbAvatar,
} from './glbAvatar';

import {
  collectV3Avatar,
  validateV3Avatar,
} from './garmentBinding';

import { applyBodyVisibility } from './bodyVisibility';
import { computeBodyMetrics } from '../utils/bodyMath';
import { calibrateAvatar } from './bodyCalibration';
import {
  measureAvatarCircumferences,
} from './bodyCircumference';

import {
  buildIndependentTrouserLegs,
} from './independentTrousers';

const profiles = [
  { gender: 'female', heightCm: 155, weightKg: 80 },
  { gender: 'female', heightCm: 155, weightKg: 150 },
  { gender: 'male', heightCm: 175, weightKg: 80 },
  { gender: 'male', heightCm: 175, weightKg: 150 },
];

function dispose(root) {
  const geometries = new Set();
  const materials = new Set();

  root.traverse(mesh => {
    if (!mesh.isMesh) return;

    geometries.add(mesh.geometry);

    const list = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    list.forEach(material => {
      if (material) materials.add(material);
    });
  });

  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

describe('V8.3 independent trouser geometry', () => {
  for (const configuration of profiles) {
    const id = [
      configuration.gender,
      configuration.heightCm,
      configuration.weightKg,
    ].join('-');

    it(`constructs independent legs for ${id}`, async () => {
      const gltf = await loadAuditGlb(
        resolve(
          'public/models',
          `${configuration.gender}.glb`
        )
      );

      const root = cloneGlbScene(gltf);

      let garment;

      try {
        expect(validateV3Avatar(root)).toBeTruthy();

        const metrics = computeBodyMetrics({
          ...configuration,
          shape: 'athletic',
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

        const style = configuration.gender === 'female'
          ? 'palazzo'
          : 'trousers';

        garment = buildIndependentTrouserLegs(
          wrapper,
          { style }
        );

        expect(garment).not.toBeNull();
        expect(garment.children).toHaveLength(2);

        const report = [];

        for (const mesh of garment.children) {
          const geometry = mesh.geometry;

          const position =
            geometry.getAttribute('position');

          const normal =
            geometry.getAttribute('normal');

          const uv =
            geometry.getAttribute('uv');

          expect(position.count).toBe(2080);
          expect(normal.count).toBe(position.count);
          expect(uv.count).toBe(position.count);
          expect(geometry.index.count / 3).toBe(3968);

          for (const attribute of [
            position,
            normal,
            uv,
          ]) {
            expect(
              Array.from(attribute.array)
                .every(Number.isFinite)
            ).toBe(true);
          }

          const first = new THREE.Vector3();
          const last = new THREE.Vector3();

          let maximumSeamGap = 0;
          let maximumNormalGap = 0;

          for (let row = 0; row < 32; row++) {
            const start = row * 65;
            const end = start + 64;

            first.fromBufferAttribute(position, start);
            last.fromBufferAttribute(position, end);

            maximumSeamGap = Math.max(
              maximumSeamGap,
              first.distanceTo(last)
            );

            first.fromBufferAttribute(normal, start);
            last.fromBufferAttribute(normal, end);

            maximumNormalGap = Math.max(
              maximumNormalGap,
              first.distanceTo(last)
            );
          }

          expect(maximumSeamGap).toBeLessThan(1e-6);
          expect(maximumNormalGap).toBeLessThan(1e-6);

          geometry.computeBoundingBox();

          const size = geometry.boundingBox.getSize(
            new THREE.Vector3()
          );

          report.push({
            name: mesh.name,
            vertices: position.count,
            triangles: geometry.index.count / 3,
            widthCm: Number((size.x * 100).toFixed(2)),
            heightCm: Number((size.y * 100).toFixed(2)),
            depthCm: Number((size.z * 100).toFixed(2)),
            maximumSeamGap,
            maximumNormalGap,
          });
        }


        // Measure horizontal separation between
        // the independent leg contours.
        const leftMesh = garment.children.find(
          mesh => mesh.name === 'independent-leftLeg'
        );

        const rightMesh = garment.children.find(
          mesh => mesh.name === 'independent-rightLeg'
        );

        expect(leftMesh).toBeDefined();
        expect(rightMesh).toBeDefined();

        const leftPosition =
          leftMesh.geometry.getAttribute('position');

        const rightPosition =
          rightMesh.geometry.getAttribute('position');

        const separationReport = [];

        const rings = 32;
        const stride = 65;

        for (let row = 0; row < rings; row++) {
          let leftMaximumX = -Infinity;
          let rightMinimumX = Infinity;

          const start = row * stride;

          for (let col = 0; col < stride; col++) {
            const index = start + col;

            leftMaximumX = Math.max(
              leftMaximumX,
              leftPosition.getX(index)
            );

            rightMinimumX = Math.min(
              rightMinimumX,
              rightPosition.getX(index)
            );
          }

          const leftY = leftPosition.getY(start);
          const rightY = rightPosition.getY(start);

          expect(leftY).toBeCloseTo(rightY, 6);

          const gap =
            rightMinimumX - leftMaximumX;

          expect(Number.isFinite(gap)).toBe(true);

          separationReport.push({
            row,
            normalizedHeight:
              0.065 + (0.42 - 0.065) *
              row / (rings - 1),
            heightCm:
              Number((leftY * 100).toFixed(3)),
            horizontalGapCm:
              Number((gap * 100).toFixed(3)),
            projectedOverlap: gap < 0,
          });
        }

        const overlappingRings =
          separationReport.filter(
            ring => ring.projectedOverlap
          );

        console.log(
          `\\n===== LEG SEPARATION: ${id} =====`
        );

        console.log(JSON.stringify({
          id,
          rings: separationReport.length,
          separatedRings:
            rings - overlappingRings.length,
          overlappingRings:
            overlappingRings.length,
          firstProjectedOverlap:
            overlappingRings[0] || null,
          minimumGapCm: Math.min(
            ...separationReport.map(
              ring => ring.horizontalGapCm
            )
          ),
          maximumGapCm: Math.max(
            ...separationReport.map(
              ring => ring.horizontalGapCm
            )
          ),
          sections: separationReport,
        }, null, 2));

        const after = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        expect(after).toEqual(before);
        expect(avatar.garment.visible).toBe(true);

        console.log(`\n===== TROUSER AUDIT: ${id} =====`);

        console.log(JSON.stringify({
          id,
          style,
          measurementsPreserved: true,
          nativeGarmentPreserved: true,
          geometry: report,
          diagnostics: garment.userData.fitCheckGarment,
        }, null, 2));

      } finally {
        if (garment) dispose(garment);
        dispose(root);
      }
    }, 60000);
  }
});
