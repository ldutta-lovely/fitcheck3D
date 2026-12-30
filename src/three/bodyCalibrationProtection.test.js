import { describe, expect, it } from 'vitest';

import {
  torsoInfluence,
  calibratePoint,
} from './bodyCalibrationField';

const frame = {
  minY: 0,
  height: 1,
  centerX: 0,
  centerZ: 0,
};

const scales = {
  chest: 1.2,
  waist: 0.9,
  hip: 1.1,
};

describe('V8 anatomical protection', () => {
  it('preserves vertical coordinates', () => {
    for (let i = 0; i <= 100; i++) {
      const point = {
        x: 0.08,
        y: i / 100,
        z: 0.1,
      };

      const result = calibratePoint(
        point, frame, scales
      );

      expect(result.y).toBe(point.y);
    }
  });

  it('preserves the head', () => {
    const point = {
      x: 0.05,
      y: 0.95,
      z: 0.04,
    };

    expect(
      calibratePoint(point, frame, scales)
    ).toEqual(point);
  });

  it('preserves the feet', () => {
    const point = {
      x: 0.08,
      y: 0.02,
      z: 0.04,
    };

    expect(
      calibratePoint(point, frame, scales)
    ).toEqual(point);
  });

  it('preserves the lower legs', () => {
    const point = {
      x: 0.07,
      y: 0.25,
      z: 0.06,
    };

    expect(
      calibratePoint(point, frame, scales)
    ).toEqual(point);
  });

  it('protects distal arm vertices', () => {
    const point = {
      x: 0.30,
      y: 0.73,
      z: 0.03,
    };

    expect(
      calibratePoint(point, frame, scales)
    ).toEqual(point);
  });

  it('protects hand vertices', () => {
    const point = {
      x: 0.40,
      y: 0.50,
      z: 0.03,
    };

    expect(
      calibratePoint(point, frame, scales)
    ).toEqual(point);
  });

  it('expands central chest vertices', () => {
    const point = {
      x: 0.08,
      y: 0.73,
      z: 0.1,
    };

    const result = calibratePoint(
      point, frame, scales
    );

    expect(result.x).toBeCloseTo(0.096);
    expect(result.z).toBeCloseTo(0.12);
  });

  it('reduces central waist vertices', () => {
    const point = {
      x: 0.08,
      y: 0.61,
      z: 0.1,
    };

    const result = calibratePoint(
      point, frame, scales
    );

    expect(result.x).toBeCloseTo(0.072);
    expect(result.z).toBeCloseTo(0.09);
  });

  it('expands central hip vertices', () => {
    const point = {
      x: 0.08,
      y: 0.53,
      z: 0.1,
    };

    const result = calibratePoint(
      point, frame, scales
    );

    expect(result.x).toBeCloseTo(0.088);
    expect(result.z).toBeCloseTo(0.11);
  });

  it('maintains bilateral symmetry', () => {
    for (let i = 0; i <= 100; i++) {
      const x = i / 250;

      expect(
        torsoInfluence(0.73, x)
      ).toBeCloseTo(
        torsoInfluence(0.73, -x)
      );
    }
  });

  it('maintains a smooth lateral transition', () => {
    for (let i = 0; i < 400; i++) {
      const before = torsoInfluence(
        0.73, i / 1000
      );

      const after = torsoInfluence(
        0.73, (i + 1) / 1000
      );

      expect(
        Math.abs(after - before)
      ).toBeLessThan(0.025);
    }
  });

  it('does not mutate the original point', () => {
    const point = Object.freeze({
      x: 0.08,
      y: 0.73,
      z: 0.1,
    });

    expect(
      calibratePoint(point, frame, scales)
    ).not.toBe(point);
  });

  it('applies the same field to identical positions', () => {
    const bodyPoint = {
      x: 0.08,
      y: 0.73,
      z: 0.1,
    };

    const garmentPoint = {
      ...bodyPoint,
    };

    expect(
      calibratePoint(bodyPoint, frame, scales)
    ).toEqual(
      calibratePoint(garmentPoint, frame, scales)
    );
  });

  it('rejects invalid body height', () => {
    expect(() => calibratePoint(
      { x: 0.1, y: 0.5, z: 0.1 },
      { ...frame, height: 0 },
      scales
    )).toThrow();
  });
});
