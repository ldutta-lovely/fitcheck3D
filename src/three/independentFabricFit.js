import { applyTorsoFabricDrape } from './torsoFabricDrape';
import * as THREE from 'three';
import { smoothSurfaceNormals } from './surfaceNormals';

const FIT_CLEARANCE = {
  snug: 0.004,
  regular: 0.012,
  relaxed: 0.024,
  oversized: 0.038,
};

function smoothstep(a, b, value) {
  const t = THREE.MathUtils.clamp(
    (value - a) / (b - a), 0, 1
  );

  return t * t * (3 - 2 * t);
}

export function refineIndependentFabric(
  group,
  body,
  item,
  preference = 'regular'
) {
  body.updateWorldMatrix(true, false);
  group.updateMatrixWorld(true, true);

  const bounds = new THREE.Box3()
    .setFromObject(body);

  const height = bounds.max.y - bounds.min.y;

  if (!Number.isFinite(height) || height < 0.5) {
    return group;
  }

  const centerX = (bounds.min.x + bounds.max.x) / 2;

  const bodyPosition =
    body.geometry.getAttribute('position');

  const point = new THREE.Vector3();
  const sections = Array.from(
    { length: 100 },
    () => ({
      minZ: Infinity,
      maxZ: -Infinity,
    })
  );

  for (let i = 0; i < bodyPosition.count; i++) {
    point.fromBufferAttribute(bodyPosition, i)
      .applyMatrix4(body.matrixWorld);

    const y = (point.y - bounds.min.y) / height;

    if (Math.abs(point.x - centerX) > height * 0.13) {
      continue;
    }

    const index = THREE.MathUtils.clamp(
      Math.floor(y * 100), 0, 99
    );

    sections[index].minZ = Math.min(
      sections[index].minZ, point.z
    );

    sections[index].maxZ = Math.max(
      sections[index].maxZ, point.z
    );
  }

  function centerDepth(y) {
    let total = 0;
    let count = 0;

    const index = Math.floor(y * 100);

    for (let k = -3; k <= 3; k++) {
      const section = sections[index + k];

      if (!section ||
          !Number.isFinite(section.minZ)) {
        continue;
      }

      total += (section.minZ + section.maxZ) / 2;
      count++;
    }

    return count
      ? total / count
      : (bounds.min.z + bounds.max.z) / 2;
  }

  const isTop = [
    'tshirt', 'oversized_tee'
  ].includes(item.style);

  const clearance =
    FIT_CLEARANCE[preference] ??
    FIT_CLEARANCE.regular;

  group.traverse((mesh) => {
    if (!mesh.isMesh) return;

    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');

    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);

      const y = (point.y - bounds.min.y) / height;

      const depth = centerDepth(y);
      const x = point.x - centerX;
      const z = point.z - depth;

      if (isTop) {
        const torsoWeight =
          1 - smoothstep(
            height * 0.11,
            height * 0.19,
            Math.abs(x)
          );

        const collarProtection =
          1 - smoothstep(0.78, 0.85, y);

        const hemWeight =
          1 - smoothstep(0.55, 0.64, y);

        const styleEase =
          item.style === 'oversized_tee'
            ? 0.016
            : 0;

        const ease =
          (clearance + styleEase + hemWeight * 0.014)
          * torsoWeight
          * collarProtection;

        const radius = Math.hypot(x, z);

        if (radius > 0.0001) {
          point.x += x / radius * ease;
          point.z += z / radius * ease;
        }

        // Reduce the skin-tight under-bust contour.
        const drape =
          Math.exp(-Math.pow((y - 0.69) / 0.055, 2))
          * torsoWeight
          * smoothstep(0.015, 0.075, z);

        point.z += drape * 0.012;

      } else {
        // Keep the pelvis stable and loosen each leg
        // independently below the crotch.
        const legWeight =
          1 - smoothstep(0.40, 0.49, y);

        const side = x < 0 ? -1 : 1;

        const legCenter =
          centerX + side * height *
          THREE.MathUtils.lerp(
            0.105, 0.065,
            smoothstep(0.08, 0.45, y)
          );

        const dx = point.x - legCenter;
        const radius = Math.hypot(dx, z);

        const ease = clearance * 0.65 * legWeight;

        if (radius > 0.0001) {
          point.x += dx / radius * ease;
          point.z += z / radius * ease;
        }
      }

      position.setXYZ(i, point.x, point.y, point.z);
    }

    position.needsUpdate = true;

    geometry.deleteAttribute('tangent');
    smoothSurfaceNormals(geometry);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });

  return applyTorsoFabricDrape(
    group,
    bounds,
    item,
    preference
  );
}
