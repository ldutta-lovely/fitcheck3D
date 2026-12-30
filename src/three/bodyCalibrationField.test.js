import { describe, expect, it } from 'vitest';

import {
  calculateRegionalScales,
  sampleCalibrationScale,
} from './bodyCalibrationField';

const measured = (value) => ({
  status: 'measured',
  circumferenceCm: value,
});

const measurements = {
  chest: measured(100),
  waist: measured(80),
  hip: measured(100),
};

describe('V8 regional calibration mathematics', () => {
  it('preserves matching measurements', () => {
    expect(calculateRegionalScales({
      chest: 100,
      waist: 80,
      hip: 100,
    }, measurements)).toEqual({
      chest: 1,
      waist: 1,
      hip: 1,
    });
  });

  it('calculates expansion factors', () => {
    const scales = calculateRegionalScales({
      chest: 120,
      waist: 88,
      hip: 110,
    }, measurements);

    expect(scales.chest).toBeCloseTo(1.2);
    expect(scales.waist).toBeCloseTo(1.1);
    expect(scales.hip).toBeCloseTo(1.1);
  });

  it('calculates reduction factors', () => {
    const scales = calculateRegionalScales({
      chest: 90,
      waist: 72,
      hip: 80,
    }, measurements);

    expect(scales.chest).toBeCloseTo(0.9);
    expect(scales.waist).toBeCloseTo(0.9);
    expect(scales.hip).toBeCloseTo(0.8);
  });

  it('bounds excessive expansion', () => {
    const scales = calculateRegionalScales({
      chest: 200,
      waist: 160,
      hip: 200,
    }, measurements);

    expect(scales).toEqual({
      chest: 1.3,
      waist: 1.3,
      hip: 1.3,
    });
  });

  it('bounds excessive reduction', () => {
    const scales = calculateRegionalScales({
      chest: 30,
      waist: 30,
      hip: 30,
    }, measurements);

    expect(scales).toEqual({
      chest: 0.75,
      waist: 0.75,
      hip: 0.75,
    });
  });

  it('rejects unavailable contours', () => {
    expect(calculateRegionalScales({
      chest: 100,
      waist: 80,
      hip: 100,
    }, {
      ...measurements,
      waist: {
        status: 'unavailable',
        circumferenceCm: null,
      },
    })).toBeNull();
  });

  it('rejects invalid targets', () => {
    expect(calculateRegionalScales({
      chest: NaN,
      waist: 80,
      hip: 100,
    }, measurements)).toBeNull();
  });

  const scales = {
    chest: 1.2,
    waist: 0.9,
    hip: 1.1,
  };

  it('matches the chest landmark', () => {
    expect(
      sampleCalibrationScale(0.73, scales)
    ).toBeCloseTo(1.2);
  });

  it('matches the waist landmark', () => {
    expect(
      sampleCalibrationScale(0.61, scales)
    ).toBeCloseTo(0.9);
  });

  it('matches the hip landmark', () => {
    expect(
      sampleCalibrationScale(0.53, scales)
    ).toBeCloseTo(1.1);
  });

  it('preserves geometry outside the torso band', () => {
    for (const y of [0, 0.2, 0.4, 0.85, 0.95, 1]) {
      expect(
        sampleCalibrationScale(y, scales)
      ).toBe(1);
    }
  });

  it('interpolates without overshooting', () => {
    for (let i = 0; i <= 1000; i++) {
      const value = sampleCalibrationScale(
        i / 1000,
        scales
      );

      expect(value).toBeGreaterThanOrEqual(
        0.9 - 1e-9
      );

      expect(value).toBeLessThanOrEqual(
        1.2 + 1e-9
      );
    }
  });

  it('maintains continuity around landmarks', () => {
    for (const y of [0.40, 0.53, 0.61, 0.73, 0.85]) {
      const before = sampleCalibrationScale(
        y - 0.00001,
        scales
      );

      const after = sampleCalibrationScale(
        y + 0.00001,
        scales
      );

      expect(
        Math.abs(after - before)
      ).toBeLessThan(0.0001);
    }
  });
});
