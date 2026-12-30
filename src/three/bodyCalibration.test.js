import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  evaluateCalibrationError,
  calibrateAvatar,
  CALIBRATION_OPTIONS,
} from './bodyCalibration';

import {
  measureAvatarCircumferences,
} from './bodyCircumference';

const targets = {
  chest: 100,
  waist: 80,
  hip: 100,
};

const section = (value) => ({
  status: 'measured',
  circumferenceCm: value,
  rejectedComponents: 0,
});

function createAvatar() {
  const wrapper = new THREE.Group();

  function mesh(name) {
    const geometry = new THREE.CylinderGeometry(
      0.12, 0.12, 1, 64, 100
    );

    geometry.translate(0, 0.5, 0);

    const object = new THREE.Mesh(geometry);

    object.name = name;
    object.userData.fitCheckVolumeBaked = true;

    return object;
  }

  const body = mesh(
    'FitCheck_Female_V3_Body'
  );

  const garment = mesh(
    'FitCheck_Female_V3_Garment'
  );

  wrapper.add(body, garment);
  wrapper.updateMatrixWorld(true);

  return {
    wrapper,
    avatar: { body, garment },
  };
}

describe('V8 calibration controller', () => {
  it('calculates measurement errors', () => {
    const result = evaluateCalibrationError(
      targets,
      {
        measurements: {
          chest: section(95),
          waist: section(85),
          hip: section(90),
        },
      }
    );

    expect(result.errors).toEqual({
      chest: -5,
      waist: 5,
      hip: -10,
    });

    expect(result.meanAbsoluteError)
      .toBeCloseTo(20 / 3);

    expect(result.maximumAbsoluteError)
      .toBe(10);
  });

  it('rejects unavailable measurements', () => {
    expect(
      evaluateCalibrationError(targets, null)
    ).toBeNull();
  });

  it('rejects invalid targets', () => {
    expect(evaluateCalibrationError(
      { ...targets, waist: NaN },
      {
        measurements: {
          chest: section(100),
          waist: section(80),
          hip: section(100),
        },
      }
    )).toBeNull();
  });

  it('rejects rejected contour components', () => {
    expect(evaluateCalibrationError(
      targets,
      {
        measurements: {
          chest: section(100),
          waist: {
            ...section(80),
            rejectedComponents: 1,
          },
          hip: section(100),
        },
      }
    )).toBeNull();
  });

  it('recognizes matching measurements', () => {
    const result = evaluateCalibrationError(
      targets,
      {
        measurements: {
          chest: section(100),
          waist: section(80),
          hip: section(100),
        },
      }
    );

    expect(result.meanAbsoluteError).toBe(0);
    expect(result.maximumAbsoluteError).toBe(0);
  });

  it('preserves an already matching avatar', () => {
    const { wrapper, avatar } = createAvatar();

    const baseline = measureAvatarCircumferences(
      wrapper, avatar.body
    );

    expect(baseline).not.toBeNull();

    const matching = Object.fromEntries(
      Object.entries(baseline.measurements)
        .map(([key, value]) => [
          key,
          value.circumferenceCm,
        ])
    );

    const original = avatar.body.geometry
      .getAttribute('position');

    const result = calibrateAvatar(
      wrapper, avatar, matching
    );

    expect(result.status).toBe('converged');
    expect(result.iterations).toBe(0);

    expect(
      avatar.body.geometry.getAttribute('position')
    ).toBe(original);
  });

  it('improves a moderate expansion target', () => {
    const { wrapper, avatar } = createAvatar();

    const result = calibrateAvatar(
      wrapper,
      avatar,
      {
        chest: 82,
        waist: 80,
        hip: 83,
      }
    );

    expect(result.iterations)
      .toBeGreaterThan(0);

    expect(result.finalError.meanAbsoluteError)
      .toBeLessThan(
        result.initialError.meanAbsoluteError
      );
  });

  it('respects iteration and displacement limits', () => {
    const { wrapper, avatar } = createAvatar();

    const result = calibrateAvatar(
      wrapper,
      avatar,
      {
        chest: 150,
        waist: 145,
        hip: 160,
      }
    );

    expect(result.iterations)
      .toBeLessThanOrEqual(
        CALIBRATION_OPTIONS.maxIterations
      );

    expect(result.totalDisplacementCm)
      .toBeLessThanOrEqual(
        CALIBRATION_OPTIONS.maximumDisplacementCm
      );

    for (const scale of Object.values(
      result.cumulativeScales
    )) {
      expect(scale).toBeGreaterThanOrEqual(0.75);
      expect(scale).toBeLessThanOrEqual(1.30);
    }
  });

  it('preserves measured avatar height', () => {
    const { wrapper, avatar } = createAvatar();

    const result = calibrateAvatar(
      wrapper,
      avatar,
      {
        chest: 82,
        waist: 80,
        hip: 83,
      }
    );

    expect(result.final.heightCm)
      .toBeCloseTo(result.baseline.heightCm, 5);
  });

  it('records only improving iterations', () => {
    const { wrapper, avatar } = createAvatar();

    const result = calibrateAvatar(
      wrapper,
      avatar,
      {
        chest: 85,
        waist: 82,
        hip: 85,
      }
    );

    expect(result.history.length)
      .toBeGreaterThan(0);

    for (const iteration of result.history) {
      expect(iteration.improvementCm)
        .toBeGreaterThanOrEqual(
          CALIBRATION_OPTIONS.minimumImprovementCm
        );
    }
  });
});
