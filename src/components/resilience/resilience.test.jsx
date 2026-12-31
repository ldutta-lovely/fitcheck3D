// @vitest-environment jsdom

import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';

import AppErrorBoundary from './AppErrorBoundary';
import { Spinner, ViewSkeleton } from './Loading';
import WebGLGate from './WebGLGate';
import { hasWebGL } from './webgl';
import { AVATAR_STALL_TIMEOUT_MS, useGlb } from './useGlb';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function BrokenComponent() {
  throw new Error('Sensitive internal diagnostic');
}

describe('AppErrorBoundary', () => {
  it('renders healthy child components', () => {
    render(
      <AppErrorBoundary>
        <div>Healthy application</div>
      </AppErrorBoundary>,
    );

    expect(
      screen.getByText('Healthy application'),
    ).toBeTruthy();
  });

  it('displays a safe recovery screen after a crash', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <AppErrorBoundary>
        <BrokenComponent />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeTruthy();

    expect(
      screen.getByText('FitCheck stopped working'),
    ).toBeTruthy();

    expect(
      screen.getByRole('button', { name: 'Reload page' }),
    ).toBeTruthy();

    expect(
      screen.queryByText('Sensitive internal diagnostic'),
    ).toBeNull();
  });

  it('does not clear saved data after a crash', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    localStorage.setItem('resilience-test', 'preserved');

    try {
      render(
        <AppErrorBoundary>
          <BrokenComponent />
        </AppErrorBoundary>,
      );

      expect(
        localStorage.getItem('resilience-test'),
      ).toBe('preserved');
    } finally {
      localStorage.removeItem('resilience-test');
    }
  });
});

describe('Loading components', () => {
  it('shows an indeterminate loading message', () => {
    render(<Spinner label="Loading avatar" />);

    expect(
      screen.getByRole('status').textContent,
    ).toBe('Loading avatar…');
  });

  it('shows known download progress', () => {
    render(
      <Spinner label="Loading avatar" percent={65} />,
    );

    expect(
      screen.getByRole('status').textContent,
    ).toBe('Loading avatar… 65%');
  });

  it('supports zero percent progress', () => {
    render(
      <Spinner label="Loading avatar" percent={0} />,
    );

    expect(
      screen.getByRole('status').textContent,
    ).toBe('Loading avatar… 0%');
  });

  it('provides an accessible view skeleton', () => {
    render(<ViewSkeleton />);

    expect(
      screen.getByRole('status', { name: 'Loading view' }),
    ).toBeTruthy();
  });
});

describe('WebGL capability detection', () => {
  it('detects supported WebGL 2 and releases the test context', () => {
    const loseContext = vi.fn();

    const getContext = vi.fn(() => ({
      getExtension: vi.fn(() => ({ loseContext })),
    }));

    const doc = {
      createElement: vi.fn(() => ({ getContext })),
    };

    expect(hasWebGL(doc)).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('returns false when WebGL 2 is unavailable', () => {
    const doc = {
      createElement: () => ({
        getContext: () => null,
      }),
    };

    expect(hasWebGL(doc)).toBe(false);
  });

  it('handles blocked canvas access', () => {
    const doc = {
      createElement: () => {
        throw new Error('Canvas blocked');
      },
    };

    expect(hasWebGL(doc)).toBe(false);
  });

  it('handles an unavailable document', () => {
    expect(hasWebGL(null)).toBe(false);
  });
});

describe('WebGLGate', () => {
  it('renders children when WebGL is supported', () => {
    render(
      <WebGLGate check={() => true}>
        <div>3D viewport</div>
      </WebGLGate>,
    );

    expect(screen.getByText('3D viewport')).toBeTruthy();
  });

  it('displays a fallback when WebGL is unsupported', () => {
    render(
      <WebGLGate check={() => false}>
        <div>3D viewport</div>
      </WebGLGate>,
    );

    expect(screen.getByRole('alert')).toBeTruthy();

    expect(
      screen.getByText('3D view is unavailable'),
    ).toBeTruthy();

    expect(screen.queryByText('3D viewport')).toBeNull();
  });
});

describe('useGlb', () => {
  it('times out an idle download, rejects late results and allows a fresh retry', async () => {
    vi.useFakeTimers();
    const stalled = deferred();
    const model = { scene: { name: 'retried avatar' } };
    const load = vi.fn().mockReturnValueOnce(stalled.promise).mockResolvedValueOnce(model);
    const { result } = renderHook(() => useGlb('female', load));
    const [, progress, signal] = load.mock.calls[0];

    act(() => vi.advanceTimersByTime(AVATAR_STALL_TIMEOUT_MS - 1));
    act(() => progress({ loaded: 50, total: 100 }));
    act(() => vi.advanceTimersByTime(AVATAR_STALL_TIMEOUT_MS - 1));
    expect(result.current).toMatchObject({ status: 'loading', percent: 50 });
    expect(signal.aborted).toBe(false);

    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({ status: 'error', timedOut: true, gltf: null });
    expect(signal.aborted).toBe(true);
    await act(async () => stalled.resolve({ scene: { name: 'stale avatar' } }));
    expect(result.current.status).toBe('error');

    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({ status: 'ready', timedOut: false, gltf: model });
    expect(load.mock.calls[1][2].aborted).toBe(false);
  });

  it('aborts downloads when switching models and on unmount', () => {
    const load = vi.fn(() => deferred().promise);
    const { rerender, unmount } = renderHook(({ gender }) => useGlb(gender, load), {
      initialProps: { gender: 'female' },
    });
    const femaleSignal = load.mock.calls[0][2];
    rerender({ gender: 'male' });
    expect(femaleSignal.aborted).toBe(true);

    const maleSignal = load.mock.calls[1][2];
    expect(maleSignal.aborted).toBe(false);
    unmount();
    expect(maleSignal.aborted).toBe(true);
  });

  it('starts loading and reports download progress', async () => {
    const request = deferred();
    let reportProgress;

    const load = vi.fn((_gender, onProgress) => {
      reportProgress = onProgress;
      return request.promise;
    });

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    expect(result.current.status).toBe('loading');

    act(() => {
      reportProgress({ loaded: 50, total: 100 });
    });

    expect(result.current.percent).toBe(50);

    const model = { scene: {} };

    await act(async () => {
      request.resolve(model);
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.gltf).toBe(model);
    expect(result.current.percent).toBe(100);
  });

  it('handles unknown download size', () => {
    const request = deferred();
    let reportProgress;

    const load = vi.fn((_gender, onProgress) => {
      reportProgress = onProgress;
      return request.promise;
    });

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    act(() => {
      reportProgress({ loaded: 100, total: 0 });
    });

    expect(result.current.percent).toBeNull();
    expect(result.current.status).toBe('loading');
  });

  it('clamps download progress to valid percentages', () => {
    const request = deferred();
    let reportProgress;

    const load = vi.fn((_gender, onProgress) => {
      reportProgress = onProgress;
      return request.promise;
    });

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    act(() => {
      reportProgress({ loaded: 150, total: 100 });
    });

    expect(result.current.percent).toBe(100);

    act(() => {
      reportProgress({ loaded: -10, total: 100 });
    });

    expect(result.current.percent).toBe(0);
  });

  it('recovers from a failed download through retry', async () => {
    const model = { scene: {} };

    const load = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(model);

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    expect(result.current.gltf).toBe(model);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('handles rejected loading requests', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const load = vi.fn().mockRejectedValue(
      new Error('Network unavailable'),
    );

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });

    expect(result.current.gltf).toBeNull();
  });

  it('handles synchronous loader exceptions', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const load = vi.fn(() => {
      throw new Error('Loader failed');
    });

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
  });

  it('ignores outdated avatar responses', async () => {
    const femaleRequest = deferred();
    const maleRequest = deferred();

    const femaleModel = { scene: { name: 'female' } };
    const maleModel = { scene: { name: 'male' } };

    const load = vi.fn((gender) =>
      gender === 'female'
        ? femaleRequest.promise
        : maleRequest.promise,
    );

    const { result, rerender } = renderHook(
      ({ gender }) => useGlb(gender, load),
      { initialProps: { gender: 'female' } },
    );

    rerender({ gender: 'male' });

    await act(async () => {
      maleRequest.resolve(maleModel);
    });

    expect(result.current.gltf).toBe(maleModel);

    await act(async () => {
      femaleRequest.resolve(femaleModel);
    });

    expect(result.current.gltf).toBe(maleModel);
    expect(result.current.status).toBe('ready');
  });

  it('ignores progress events after successful loading', async () => {
    const request = deferred();
    let reportProgress;

    const load = vi.fn((_gender, onProgress) => {
      reportProgress = onProgress;
      return request.promise;
    });

    const { result } = renderHook(() =>
      useGlb('female', load),
    );

    const model = { scene: {} };

    await act(async () => {
      request.resolve(model);
    });

    act(() => {
      reportProgress({ loaded: 20, total: 100 });
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.percent).toBe(100);
    expect(result.current.gltf).toBe(model);
  });

  it('does not download a default avatar in idle mode', () => {
    const load = vi.fn();

    const { result } = renderHook(() =>
      useGlb(null, load),
    );

    expect(result.current.status).toBe('idle');
    expect(result.current.gltf).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('ignores pending results when a custom avatar takes priority', async () => {
    const request = deferred();
    const load = vi.fn(() => request.promise);

    const { result, rerender } = renderHook(
      ({ gender }) => useGlb(gender, load),
      { initialProps: { gender: 'female' } },
    );

    rerender({ gender: null });

    await act(async () => {
      request.resolve({ scene: {} });
    });

    expect(result.current.status).toBe('idle');
    expect(result.current.gltf).toBeNull();
  });
});
