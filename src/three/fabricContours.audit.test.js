// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

import { loadAuditGlb } from '../../scripts/lib/loadAuditGlb.js';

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
import { measureAvatarCircumferences } from './bodyCircumference';

import {
  extractBodyProfile,
  sampleRadialEnvelopes,
} from './bodyProfile';

import {
  smoothFabricContours,
  measureContourRoughness,
} from './fabricContours';

const profiles = [
  { gender: 'female', heightCm: 155, weightKg: 80 },
  { gender: 'female', heightCm: 155, weightKg: 150 },
  { gender: 'male', heightCm: 175, weightKg: 80 },
  { gender: 'male', heightCm: 175, weightKg: 150 },
];

const regions = [
  { name: 'torso', start: 0.60, end: 0.78 },
  { name: 'pelvis', start: 0.49, end: 0.59 },
  { name: 'leftLeg', start: 0.065, end: 0.42 },
  { name: 'rightLeg', start: 0.065, end: 0.42 },
];

function round(value, digits = 3) {
  return Number(value.toFixed(digits));
}

describe('V8.3 actual GLB fabric contours', () => {
  for (const configuration of profiles) {
    const id = [
      configuration.gender,
      configuration.heightCm,
      configuration.weightKg,
    ].join('-');

    it(`audits ${id}`, async () => {
      const gltf = await loadAuditGlb(
        resolve(
          'public/models',
          `${configuration.gender}.glb`
        )
      );

      const root = cloneGlbScene(gltf);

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

        const beforeMeasurements =
          measureAvatarCircumferences(
            wrapper,
            avatar.body
          );

        const profile = extractBodyProfile(wrapper);

        expect(profile).not.toBeNull();

        const reports = [];

        for (const region of regions) {
          const original = sampleRadialEnvelopes(
            profile,
            region.name,
            region.start,
            region.end,
            32,
            64
          );

          expect(original.length).toBeGreaterThan(1);

          const snapshot = JSON.stringify(original);

          const smoothed = smoothFabricContours(original);

          const before =
            measureContourRoughness(original);

          const after =
            measureContourRoughness(smoothed);

          let maximumExpansion = 0;
          let totalExpansion = 0;
          let samples = 0;
          let shrinkViolations = 0;

          for (let row = 0; row < original.length; row++) {
            for (let col = 0; col < 64; col++) {
              const expansion =
                smoothed[row].radii[col] -
                original[row].radii[col];

              if (expansion < -1e-9) {
                shrinkViolations++;
              }

              maximumExpansion = Math.max(
                maximumExpansion,
                expansion
              );

              totalExpansion += expansion;
              samples++;
            }
          }

          const improvement = before.total > 0
            ? (
                (before.total - after.total) /
                before.total
              ) * 100
            : 0;

          reports.push({
            region: region.name,
            requestedRings: 32,
            actualRings: original.length,
            radialSamples: samples,
            angularBefore: round(before.angular),
            angularAfter: round(after.angular),
            verticalBefore: round(before.vertical),
            verticalAfter: round(after.vertical),
            totalBefore: round(before.total),
            totalAfter: round(after.total),
            improvementPercent: round(improvement, 2),
            maximumExpansionCm:
              round(maximumExpansion * 100),
            meanExpansionCm:
              round(totalExpansion / samples * 100),
            shrinkViolations,
          });

          expect(shrinkViolations).toBe(0);

          expect(maximumExpansion)
            .toBeLessThanOrEqual(0.025000001);

          expect(JSON.stringify(original))
            .toBe(snapshot);

          expect(Number.isFinite(after.total))
            .toBe(true);
        }

        const afterMeasurements =
          measureAvatarCircumferences(
            wrapper,
            avatar.body
          );

        expect(afterMeasurements)
          .toEqual(beforeMeasurements);

        console.log(
          `\n===== FABRIC CONTOUR AUDIT: ${id} =====`
        );

        console.log(JSON.stringify({
          id,
          calibration: calibration.status,
          regions: reports,
          measurementsPreserved: true,
        }, null, 2));

      } finally {
        const geometries = new Set();
        const materials = new Set();

        root.traverse((mesh) => {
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
    }, 60000);
  }
});
