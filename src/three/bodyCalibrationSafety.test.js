import { describe, expect, it } from 'vitest';

import {
  calibratePoint,
} from './bodyCalibrationField';

const frame = {
  minY: 0,
  height: 1,
  centerX: 0,
  centerZ: 0,
};

describe('V8 deformation safety diagnostics', () => {
  it('audits horizontal mapping monotonicity', () => {
    const factors = [
      0.75,
      0.85,
      1,
      1.1,
      1.2,
      1.3,
    ];

    let samples = 0;
    let violations = 0;
    let minimumSlope = Infinity;

    const examples = [];

    for (const factor of factors) {
      const scales = {
        chest: factor,
        waist: factor,
        hip: factor,
      };

      for (let yi = 40; yi <= 85; yi++) {
        const y = yi / 100;

        let previous = null;

        for (let xi = 0; xi <= 400; xi++) {
          const x = xi / 1000;

          const point = calibratePoint(
            { x, y, z: 0.1 },
            frame,
            scales
          );

          expect(Number.isFinite(point.x))
            .toBe(true);

          if (previous !== null) {
            const slope =
              (point.x - previous) / 0.001;

            minimumSlope = Math.min(
              minimumSlope,
              slope
            );

            samples++;

            if (slope <= 0) {
              violations++;

              if (examples.length < 10) {
                examples.push({
                  factor,
                  y,
                  x,
                  slope,
                });
              }
            }
          }

          previous = point.x;
        }
      }
    }

    console.log(JSON.stringify({
      samples,
      violations,
      minimumSlope,
      monotonic: violations === 0,
      examples,
    }, null, 2));

    expect(samples).toBe(110400);
    expect(violations).toBe(0);
    expect(minimumSlope).toBeGreaterThan(0);
  });
});
