import { useCallback, useEffect, useState } from 'react';
import { loadDefaultGlbAvatar } from '../../three/glbAvatar.js';

export const AVATAR_STALL_TIMEOUT_MS = 30_000;

const START = {
  status: 'loading',
  gltf: null,
  percent: null,
  timedOut: false,
};

const IDLE = { ...START, status: 'idle' };

export function useGlb(
  gender,
  load = loadDefaultGlbAvatar,
) {
  const [attempt, setAttempt] = useState(0);

  const [state, setState] = useState({
    ...START,
    gender,
    attempt: 0,
  });

  useEffect(() => {
    if (!gender) return;

    let active = true;
    let settled = false;
    let timeout;
    const controller = new AbortController();

    const update = (next) => {
      if (!active) return;

      setState({
        ...START,
        ...next,
        gender,
        attempt,
      });
    };

    update({});

    function waitForProgress() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        settled = true;
        controller.abort();
        update({ status: 'error', timedOut: true });
      }, AVATAR_STALL_TIMEOUT_MS);
    }

    const onProgress = ({ loaded, total }) => {
      if (!active || settled) return;
      waitForProgress();

      const percent =
        Number.isFinite(loaded) &&
        Number.isFinite(total) &&
        total > 0
          ? Math.max(
              0,
              Math.min(100, Math.round((loaded / total) * 100)),
            )
          : null;

      update({ percent });
    };

    async function run() {
      try {
        const gltf = await load(gender, onProgress, controller.signal);
        if (settled) return;

        if (!gltf) {
          update({ status: 'error' });
          return;
        }

        update({
          status: 'ready',
          gltf,
          percent: 100,
        });
      } catch (error) {
        if (active && !settled) {
          console.error('[useGlb] Avatar loading failed:', error);
          update({ status: 'error' });
        }
      } finally {
        settled = true;
        clearTimeout(timeout);
      }
    }

    waitForProgress();
    run();

    return () => {
      active = false;
      clearTimeout(timeout);
      if (!settled) controller.abort();
    };
  }, [gender, load, attempt]);

  const retry = useCallback(() => {
    setAttempt((previous) => previous + 1);
  }, []);

  const current = !gender
    ? IDLE
    : state.gender === gender && state.attempt === attempt
      ? state
      : START;

  return {
    status: current.status,
    gltf: current.gltf,
    percent: current.percent,
    timedOut: current.timedOut,
    retry,
  };
}
