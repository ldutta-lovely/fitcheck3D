// @vitest-environment node

import { describe, expect, it } from 'vitest';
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

import {
  applyBodyVisibility,
} from './bodyVisibility';

import {
  computeBodyMetrics,
} from '../utils/bodyMath';

import {
  calibrateAvatar,
  CALIBRATION_OPTIONS,
} from './bodyCalibration';

import {
  measureAvatarCircumferences,
} from './bodyCircumference';

const REGIONS = ['chest', 'waist', 'hip'];

const profiles = [
  {
    id: 'female-moderate',
    gender: 'female',
    heightCm: 155,
    weightKg: 80,
  },
  {
    id: 'female-extreme',
    gender: 'female',
    heightCm: 155,
    weightKg: 150,
  },
  {
    id: 'male-moderate',
    gender: 'male',
    heightCm: 175,
    weightKg: 80,
  },
  {
    id: 'male-extreme',
    gender: 'male',
    heightCm: 175,
    weightKg: 150,
  },
  {
    id: 'female-custom',
    gender: 'female',
    heightCm: 155,
    weightKg: 80,
    customMeasurements: {
      chest: 120,
      waist: 105,
      hip: 130,
    },
  },
  {
    id: 'male-custom',
    gender: 'male',
    heightCm: 175,
    weightKg: 80,
    customMeasurements: {
      chest: 130,
      waist: 100,
      hip: 120,
    },
  },
];

describe('V8 actual GLB calibration', () => {
  for (const profile of profiles) {
    it(`calibrates ${profile.id}`, async () => {
      const gltf = await loadAuditGlb(
        resolve(
          'public/models',
          `${profile.gender}.glb`
        )
      );

      const root = cloneGlbScene(gltf);

      try {
        expect(validateV3Avatar(root))
          .toBeTruthy();

        const metrics = computeBodyMetrics({
          ...profile,
          shape: 'athletic',
        });

        const morphs = applyMorphTargets(
          root,
          metrics
        );

        expect(morphs).toHaveLength(7);

        const avatar = collectV3Avatar(root);

        expect(avatar.body).toBeDefined();
        expect(avatar.garment).toBeDefined();

        applyBodyVisibility(
          avatar.body,
          true
        );

        const wrapper = normalizeGlbAvatar(
          root,
          metrics.heightCm
        );

        const original = [
          avatar.body,
          avatar.garment,
        ].map((mesh) => ({
          mesh,
          geometry: mesh.geometry,
          index: mesh.geometry.index,
          uv: mesh.geometry.getAttribute('uv'),
          vertexCount: mesh.geometry
            .getAttribute('position').count,
        }));

        const result = calibrateAvatar(
          wrapper,
          avatar,
          metrics.measurementsCm
        );

        expect(result.status)
          .not.toBe('unavailable');

        expect(result.final).not.toBeNull();

        const rows = REGIONS.map((region) => {
          const target =
            metrics.measurementsCm[region];

          const before =
            result.baseline.measurements[region]
              .circumferenceCm;

          const after =
            result.final.measurements[region]
              .circumferenceCm;

          return {
            region,
            target,
            V7: before,
            V8: after,
            V7Error: Number(
              Math.abs(before - target)
                .toFixed(2)
            ),
            V8Error: Number(
              Math.abs(after - target)
                .toFixed(2)
            ),
          };
        });

        console.log(
          `\n===== ${profile.id} =====`
        );

        console.table(rows);

        console.log(JSON.stringify({
          status: result.status,
          iterations: result.iterations,
          reason: result.reason,
          initialMAE:
            result.initialError.meanAbsoluteError,
          finalMAE:
            result.finalError.meanAbsoluteError,
          maximumError:
            result.finalError.maximumAbsoluteError,
          cumulativeScales:
            result.cumulativeScales,
          displacementCm:
            result.totalDisplacementCm,
          history: result.history,
        }, null, 2));

        expect(
          result.finalError.meanAbsoluteError
        ).toBeLessThanOrEqual(
          result.initialError.meanAbsoluteError
        );

        expect(result.iterations)
          .toBeLessThanOrEqual(
            CALIBRATION_OPTIONS.maxIterations
          );

        expect(result.totalDisplacementCm)
          .toBeLessThanOrEqual(
            CALIBRATION_OPTIONS
              .maximumDisplacementCm
          );

        expect(result.final.heightCm)
          .toBeCloseTo(
            result.baseline.heightCm,
            1
          );

        for (const region of REGIONS) {
          const measurement =
            result.final.measurements[region];

          expect(measurement.status)
            .toBe('measured');

          expect(measurement.rejectedComponents)
            .toBe(0);

          expect(
            Number.isFinite(
              measurement.circumferenceCm
            )
          ).toBe(true);
        }

        for (const scale of Object.values(
          result.cumulativeScales
        )) {
          expect(scale)
            .toBeGreaterThanOrEqual(0.75);

          expect(scale)
            .toBeLessThanOrEqual(1.30);
        }

        for (const item of original) {
          const geometry = item.mesh.geometry;

          expect(geometry).toBe(item.geometry);
          expect(geometry.index).toBe(item.index);

          expect(
            geometry.getAttribute('uv')
          ).toBe(item.uv);

          expect(
            geometry.getAttribute('position').count
          ).toBe(item.vertexCount);

          expect(
            Array.from(
              geometry.getAttribute('position')
                .array
            ).every(Number.isFinite)
          ).toBe(true);

          expect(
            Array.from(
              geometry.getAttribute('normal')
                .array
            ).every(Number.isFinite)
          ).toBe(true);
        }

        // Confirm that the reported measurements
        // match the actual accepted geometry.
        const verified =
          measureAvatarCircumferences(
            wrapper,
            avatar.body
          );

        expect(verified).toEqual(result.final);

      } finally {
        root.traverse((object) => {
          if (object.isMesh) {
            object.geometry.dispose();
          }
        });
      }
    }, 30000);
  }
});
