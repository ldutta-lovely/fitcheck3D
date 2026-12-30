import { beforeEach, describe, expect, it, vi } from 'vitest';

import { calibrateAvatar } from './bodyCalibration';
import { applyRuntimeCalibration } from './runtimeCalibration';

vi.mock('./bodyCalibration', () => ({
  calibrateAvatar: vi.fn(),
}));

function fixture() {
  return {
    wrapper: {},
    avatar: {
      body: {},
      garment: {},
    },
    metrics: {
      measurementsCm: {
        chest: 100,
        waist: 80,
        hip: 105,
      },
    },
  };
}

describe('Runtime calibration adapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(calibrateAvatar).mockReturnValue({
      status: 'converged',
      iterations: 1,
    });
  });

  it('calibrates a fresh avatar', () => {
    const { wrapper, avatar, metrics } = fixture();

    const result = applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    expect(result.status).toBe('converged');

    expect(calibrateAvatar).toHaveBeenCalledWith(
      wrapper,
      avatar,
      metrics.measurementsCm
    );
  });

  it('records execution duration', () => {
    const { wrapper, avatar, metrics } = fixture();

    const result = applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    expect(Number.isFinite(result.durationMs))
      .toBe(true);

    expect(result.durationMs)
      .toBeGreaterThanOrEqual(0);
  });

  it('prevents repeated calibration', () => {
    const { wrapper, avatar, metrics } = fixture();

    const first = applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    const second = applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    expect(second).toBe(first);
    expect(calibrateAvatar).toHaveBeenCalledTimes(1);
  });

  it('rejects changed targets on an existing avatar', () => {
    const { wrapper, avatar, metrics } = fixture();

    applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    const changed = {
      measurementsCm: {
        ...metrics.measurementsCm,
        chest: 120,
      },
    };

    expect(() => applyRuntimeCalibration(
      wrapper, avatar, changed
    )).toThrow('freshly generated avatar');

    expect(calibrateAvatar).toHaveBeenCalledTimes(1);
  });

  it('calibrates separate avatar instances independently', () => {
    const first = fixture();
    const second = fixture();

    applyRuntimeCalibration(
      first.wrapper,
      first.avatar,
      first.metrics
    );

    applyRuntimeCalibration(
      second.wrapper,
      second.avatar,
      second.metrics
    );

    expect(calibrateAvatar).toHaveBeenCalledTimes(2);
  });

  it('rejects a changed garment on a calibrated body', () => {
    const { wrapper, avatar, metrics } = fixture();

    applyRuntimeCalibration(
      wrapper, avatar, metrics
    );

    expect(() => applyRuntimeCalibration(
      wrapper,
      { ...avatar, garment: {} },
      metrics
    )).toThrow('freshly generated avatar');
  });

  it('handles missing avatar data', () => {
    expect(
      applyRuntimeCalibration(null, null, null)
    ).toBeNull();

    expect(calibrateAvatar).not.toHaveBeenCalled();
  });

  it('handles missing measurement targets', () => {
    const { wrapper, avatar } = fixture();

    expect(
      applyRuntimeCalibration(wrapper, avatar, {})
    ).toBeNull();

    expect(calibrateAvatar).not.toHaveBeenCalled();
  });
});
