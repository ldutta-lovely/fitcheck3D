import { useCallback, useEffect, useState } from 'react';
import { loadDefaultGlbAvatar } from '../../three/glbAvatar.js';

const START = {
  status: 'loading',
  gltf: null,
  percent: null,
};

const IDLE = {
  status: 'idle',
  gltf: null,
  percent: null,
};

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

    const onProgress = ({ loaded, total }) => {
      if (!active || settled) return;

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
        const gltf = await load(gender, onProgress);

        settled = true;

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
        settled = true;

        if (active) {
          console.error('[useGlb] Avatar loading failed:', error);
          update({ status: 'error' });
        }
      }
    }

    run();

    return () => {
      active = false;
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
    retry,
  };
}
