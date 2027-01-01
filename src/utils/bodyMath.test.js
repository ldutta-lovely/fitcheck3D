import { describe, expect, it } from 'vitest';
import day10SizeData from '../../scripts/fixtures/day10-size-data.json';

import {
  cmToFeetInches,
  feetInchesToCm,
  kgToLbs,
  computeBMI,
  getBMIBand,
  getShapeFactors,
  computeBodyMetrics,
  recommendSize,
  recommendItemSize,
} from './bodyMath.js';

describe('Height conversion', () => {
  it.each([
    [152.4, 5, 0],
    [167.64, 5, 6],
    [170, 5, 7],
    [182.88, 6, 0],
  ])('converts %s cm correctly', (cm, ft, inch) => {
    expect(cmToFeetInches(cm)).toEqual({
      ft,
      inch,
      label: `${ft}'${inch}"`,
    });
  });

  it('handles rounding across a foot boundary', () => {
    expect(cmToFeetInches(182)).toEqual({
      ft: 6,
      inch: 0,
      label: `6'0"`,
    });
  });

  it.each([
    [5, 0, 152],
    [5, 6, 168],
    [6, 0, 183],
  ])('converts feet and inches to cm', (ft, inch, cm) => {
    expect(feetInchesToCm(ft, inch)).toBe(cm);
  });
});

describe('Weight conversion', () => {
  it.each([
    [0, 0],
    [50, 110],
    [70, 154],
    [100, 220],
  ])('converts %s kg to pounds', (kg, lbs) => {
    expect(kgToLbs(kg)).toBe(lbs);
  });
});

describe('BMI calculation', () => {
  it.each([
    [170, 65, 22.5],
    [180, 80, 24.7],
    [160, 50, 19.5],
    [175, 90, 29.4],
    [200, 100, 25],
  ])('calculates BMI for %s cm and %s kg',
    (height, weight, expected) => {
      expect(computeBMI(height, weight)).toBe(expected);
    }
  );

  it('returns a numeric result', () => {
    expect(typeof computeBMI(170, 65)).toBe('number');
  });
});

describe('BMI band boundaries', () => {
  it.each([
    [18.4, 'slender'],
    [18.5, 'regular'],
    [24.9, 'regular'],
    [25, 'medium_full'],
    [29.9, 'medium_full'],
    [30, 'plus'],
    [40, 'plus'],
  ])('classifies BMI %s correctly', (bmi, key) => {
    expect(getBMIBand(bmi).key).toBe(key);
  });

  it('clamps the lower marker boundary', () => {
    expect(getBMIBand(10).markerPct).toBe(3);
  });

  it('clamps the upper marker boundary', () => {
    expect(getBMIBand(60).markerPct).toBe(97);
  });
});

describe('Body shape factors', () => {
  it('returns fallback factors for an unknown shape', () => {
    const factors = getShapeFactors('female', 'unknown');

    expect(factors).toBeDefined();
    expect(factors.chest).toBeGreaterThan(0);
    expect(factors.waist).toBeGreaterThan(0);
    expect(factors.hip).toBeGreaterThan(0);
  });

  it('supports male body shape factors', () => {
    expect(getShapeFactors('male', 'unknown'))
      .toBeDefined();
  });

  it('falls back to female factors for unknown gender', () => {
    expect(getShapeFactors('unknown', 'unknown'))
      .toEqual(getShapeFactors('female', 'unknown'));
  });
});

describe('Body metrics', () => {
  const profile = {
    gender: 'female',
    heightCm: 165,
    weightKg: 60,
    shape: 'unknown',
  };

  it('calculates BMI and measurements', () => {
    const metrics = computeBodyMetrics(profile);

    expect(metrics.bmi).toBe(22);
    expect(metrics.measurementsCm.chest)
      .toBeGreaterThan(0);
    expect(metrics.measurementsCm.waist)
      .toBeGreaterThan(0);
    expect(metrics.measurementsCm.hip)
      .toBeGreaterThan(0);
  });

  it('produces positive finite geometry scale factors', () => {
    const metrics = computeBodyMetrics(profile);

    for (const value of Object.values(metrics.radiiScale)) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  it('supports custom body measurements', () => {
    const metrics = computeBodyMetrics({
      ...profile,
      customMeasurements: {
        chest: 95,
        waist: 80,
        hip: 105,
      },
    });

    expect(metrics.hasCustomMeasurements).toBe(true);
    expect(metrics.measurementsCm.chest).toBe(95);
    expect(metrics.measurementsCm.waist).toBe(80);
    expect(metrics.measurementsCm.hip).toBe(105);
  });

  it('clamps extreme custom measurements', () => {
    const metrics = computeBodyMetrics({
      ...profile,
      customMeasurements: {
        chest: 999,
        waist: 1,
        hip: 999,
      },
    });

    expect(metrics.measurementsCm.chest).toBe(150);
    expect(metrics.measurementsCm.waist).toBe(50);
    expect(metrics.measurementsCm.hip).toBe(160);
  });

  it('ignores invalid custom measurements', () => {
    const metrics = computeBodyMetrics({
      ...profile,
      customMeasurements: {
        chest: NaN,
        waist: -10,
        hip: Infinity,
      },
    });

    expect(metrics.hasCustomMeasurements).toBe(false);
    expect(metrics.measurementsCm)
      .toEqual(metrics.autoMeasurementsCm);
  });

  it('keeps anatomical factors between zero and one', () => {
    const metrics = computeBodyMetrics(profile);

    for (const value of [
      metrics.muscleDef,
      metrics.skinnyFactor,
      metrics.softFactor,
    ]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

describe('Garment size recommendation', () => {
  const metrics = {
    gender: 'female',
    heightCm: 161,
    bmi: 23,
    shape: 'unknown',
    measurementsCm: {
      chest: 90,
      waist: 73,
      hip: 98,
    },
    measurementsIn: {
      chest: 35,
      waist: 29,
      hip: 39,
    },
  };

  it('recommends a medium top', () => {
    expect(recommendSize(metrics, 'top').size)
      .toBe('M');
  });

  it('recommends a medium bottom', () => {
    expect(recommendSize(metrics, 'bottom').size)
      .toBe('M (30)');
  });

  it('recommends a medium dress', () => {
    expect(recommendSize(metrics, 'dress').size)
      .toBe('M');
  });

  it('supports relaxed fit preferences', () => {
    const result = recommendSize(
      metrics, 'top', 'relaxed'
    );

    expect(result.size).toBe('L');
    expect(result.reasons)
      .toContain('+relaxed drape room');
  });

  it('reports when no available size matches', () => {
    const result = recommendSize({
      ...metrics,
      measurementsCm: {
        chest: 160,
        waist: 150,
        hip: 170,
      },
    });

    expect(result.size).toBeNull();
    expect(result.alternateSize).toBeNull();
    expect(result.status).toBe('out_of_range');
    expect(result.confidence).toBeNull();
    expect(result.chartSource).toBe('generic');
    expect(Object.values(result.bars).every(
      (bar) => bar === null
    )).toBe(true);
  });

  it('identifies recommendations as generic estimates', () => {
    const result = recommendSize(metrics);

    expect(result.status).toBe('estimated_match');
    expect(result.chartSource).toBe('generic');
    expect(result.confidence).toBeNull();
    expect(result.bars.length).toBeNull();
  });

  it('does not recommend a smaller unsuitable alternate', () => {
    const result = recommendSize({
      ...metrics,
      bmi: 21,
    });

    expect(result.size).toBe('M');
    expect(result.alternateSize).toBe('L');
  });

  it.each(['top', 'bottom', 'dress'])(
    'handles out-of-range measurements for %s',
    (slot) => {
      const result = recommendSize({
        ...metrics,
        measurementsCm: {
          chest: 180,
          waist: 170,
          hip: 190,
        },
      }, slot);

      expect(result.status).toBe('out_of_range');
      expect(result.size).toBeNull();
      expect(result.alternateSize).toBeNull();
    }
  );

  it('keeps fit scores within supported bounds', () => {
    const result = recommendSize(metrics);

    for (const bar of Object.values(result.bars)) {
      if (bar !== null) {
        expect(bar.score).toBeGreaterThanOrEqual(12);
        expect(bar.score).toBeLessThanOrEqual(92);
      }
    }
  });

  it('omits chest fit for bottom garments', () => {
    expect(recommendSize(metrics, 'bottom').bars.chest)
      .toBeNull();
  });
});

describe('BMI input validation', () => {
  it.each([
    [0, 65],
    [-170, 65],
    [170, 0],
    [170, -65],
    [NaN, 65],
    [170, NaN],
    [Infinity, 65],
    [170, Infinity],
    [-Infinity, 65],
    [170, -Infinity],
    [null, 65],
    [170, null],
    [undefined, 65],
    [170, undefined],
    ['170', 65],
    [170, '65'],
    [true, 65],
    [170, true],
    [{}, 65],
    [170, []],
  ])('rejects invalid height %s and weight %s',
    (height, weight) => {
      expect(() => computeBMI(height, weight))
        .toThrow(RangeError);
    }
  );

  it('supports minimum UI measurement boundaries', () => {
    expect(computeBMI(122, 35)).toBe(23.5);
  });

  it('supports maximum UI measurement boundaries', () => {
    expect(computeBMI(198, 150)).toBe(38.3);
  });

  it('supports decimal measurements', () => {
    expect(computeBMI(167.5, 62.5)).toBe(22.3);
  });
});

describe('Extended measurement scaling', () => {
  it.each([
    ['female', 155],
    ['male', 175],
  ])(
    'continues circumference growth for %s',
    (gender, heightCm) => {
      const profile = {
        gender,
        heightCm,
        shape: 'unknown',
      };

      const lighter = computeBodyMetrics({
        ...profile,
        weightKg: 135,
      });

      const heavier = computeBodyMetrics({
        ...profile,
        weightKg: 150,
      });

      for (const region of ['chest', 'waist', 'hip']) {
        expect(
          heavier.measurementsCm[region]
        ).toBeGreaterThan(
          lighter.measurementsCm[region]
        );
      }

      // Preserve the bounded visual scale.
      expect(heavier.massScale)
        .toBe(lighter.massScale);

      expect(heavier.radiiScale)
        .toEqual(lighter.radiiScale);
    }
  );

  it('uses the actual height in BMI calculations', () => {
    expect(computeBMI(90, 20)).toBe(24.7);
  });
});

describe('Backend brand sizing', () => {
  function chartsFor(gender) {
    return new Map(day10SizeData.charts.filter(chart => chart.gender === gender).map(chart => [
      `${chart.slot}:${chart.brand.toLowerCase()}`,
      {
        brand: chart.brand,
        rows: chart.rows.map(({ size, chestCm, waistCm, hipCm }) => ({
          size, ranges: { chest: chestCm, waist: waistCm, hip: hipCm },
        })),
      },
    ]));
  }

  it.each([
    ['female', 'Anouk', 'kurta', 95, 79, 'relaxed'],
    ['male', 'Snitch', 'oversized_tee', 103, 85, 'oversized'],
  ])('uses the %s chart and fit offsets', (gender, brand, style, chest, waist, fit) => {
    const metrics = { gender, measurementsCm: { chest, waist, hip: 100 } };
    const garment = { brand, style, slot: 'top' };
    const charts = chartsFor(gender);
    expect(recommendItemSize(metrics, garment, 'regular', charts)).toMatchObject({
      size: 'M', alternateSize: 'L', chartSource: 'brand', chart: { brand }, confidence: null,
    });
    expect(recommendItemSize(metrics, garment, fit, charts)).toMatchObject({ size: 'L', alternateSize: 'XL' });
  });

  it('prefers the product chart alias and labels the Standard fallback separately', () => {
    const metrics = { gender: 'male', measurementsCm: { chest: 103, waist: 85, hip: 100 } };
    const charts = chartsFor('male');
    expect(recommendItemSize(metrics, { brand: 'Seller', sizeChartBrand: 'Snitch', slot: 'top', style: 'oversized_tee' }, 'regular', charts))
      .toMatchObject({ chartSource: 'brand', chart: { brand: 'Snitch' }, size: 'M' });
    const trousers = { brand: 'Jack & Jones', slot: 'bottom', style: 'trousers' };
    expect(recommendItemSize(metrics, trousers, 'regular', charts)).toMatchObject({
      chartSource: 'standard', chart: { brand: 'Standard' }, size: '32', bars: { chest: null },
    });
    expect(recommendItemSize({ ...metrics, measurementsIn: { waist: 33 } }, trousers, 'regular', null))
      .toMatchObject({ chartSource: 'generic' });
  });

  it.each([
    [72, 79, 'regular'],
    [138, 110, 'snug'],
    [117, 102, 'oversized'],
  ])('reports no suitable size for chest %s and waist %s with %s fit', (chest, waist, fit) => {
    const metrics = { gender: 'female', measurementsCm: { chest, waist, hip: 100 } };
    const result = recommendItemSize(metrics, { brand: 'Anouk', slot: 'top', style: 'kurta' }, fit, chartsFor('female'));
    expect(result).toMatchObject({ chartSource: 'brand', status: 'out_of_range', size: null, alternateSize: null });
    expect(Object.values(result.bars).every(bar => bar === null)).toBe(true);
  });
});
