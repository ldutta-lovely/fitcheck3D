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
  measureAvatarCircumferences,
} from './bodyCircumference';

import {
  computeBodyMetrics,
} from '../utils/bodyMath';

// V8.4 uncalibrated geometry regression baselines.
// Updated after intentional localized deformation changes.
// These are mesh reference values, not physical sizing targets.
const cases = [
  {
    gender: 'female',
    heightCm: 155,
    weightKg: 80,
    shape: 'athletic',
    expected: {
      chest: 97.8,
      waist: 88.0,
      hip: 103.3,
    },
  },
  {
    gender: 'male',
    heightCm: 175,
    weightKg: 80,
    shape: 'athletic',
    expected: {
      chest: 103.1,
      waist: 80.5,
      hip: 97.0,
    },
  },
];

describe('Actual GLB circumference audit', () => {
  for (const profile of cases) {
    it(
      `loads and measures the ${profile.gender} avatar`,
      async () => {
        const gltf = await loadAuditGlb(
          resolve(
            'public/models',
            `${profile.gender}.glb`
          )
        );

        const cloned = cloneGlbScene(gltf);

        expect(validateV3Avatar(cloned)).toBeTruthy();

        const metrics = computeBodyMetrics({
          gender: profile.gender,
          heightCm: profile.heightCm,
          weightKg: profile.weightKg,
          shape: profile.shape,
        });

        const morphs = applyMorphTargets(
          cloned,
          metrics
        );

        expect(morphs).toHaveLength(7);

        const avatar = collectV3Avatar(cloned);

        expect(avatar).toBeTruthy();

        applyBodyVisibility(avatar.body, true);

        const wrapper = normalizeGlbAvatar(
          cloned,
          metrics.heightCm
        );

        const report = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        expect(report).not.toBeNull();

        expect(report.heightCm).toBeCloseTo(
          profile.heightCm,
          1
        );

        console.log(
          JSON.stringify({
            gender: profile.gender,
            heightCm: profile.heightCm,
            weightKg: profile.weightKg,
            estimated: metrics.measurementsCm,
            geometric: report.measurements,
          }, null, 2)
        );

        for (const region of [
          'chest',
          'waist',
          'hip',
        ]) {
          const result = report.measurements[region];

          expect(result.status).toBe('measured');
          expect(result.rejectedComponents).toBe(0);

          expect(
            Math.abs(
              result.circumferenceCm -
              profile.expected[region]
            )
          ).toBeLessThanOrEqual(0.2);
        }

        cloned.traverse((object) => {
          if (object.isMesh) {
            object.geometry.dispose();
          }
        });
      },
      30000
    );
  }
});
