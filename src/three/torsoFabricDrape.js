import * as THREE from 'three';
import { smoothSurfaceNormals } from './surfaceNormals';

function smoothstep(a, b, value) {
  const t = THREE.MathUtils.clamp(
    (value - a) / (b - a), 0, 1
  );
  return t * t * (3 - 2 * t);
}

export function applyTorsoFabricDrape(
  group,
  bounds,
  item,
  preference
) {
  if (item.style !== 'oversized_tee') {
    return group;
  }

  const H = bounds.max.y - bounds.min.y;
  const cx = (bounds.min.x + bounds.max.x) / 2;

  const bins = 72;
  const rows = 64;

  const envelope = Array.from(
    { length: rows },
    () => new Float32Array(bins)
  );

  const meshes = [];
  const point = new THREE.Vector3();

  group.traverse(mesh => {
    if (mesh.isMesh) meshes.push(mesh);
  });

  const garmentBounds = new THREE.Box3()
    .setFromObject(group);

  const cz = (
    garmentBounds.min.z + garmentBounds.max.z
  ) / 2;

  function coordinates(p) {
    const x = p.x - cx;
    const z = p.z - cz;
    const y = (p.y - bounds.min.y) / H;

    const angle = (
      Math.atan2(z, x) + Math.PI * 2
    ) % (Math.PI * 2);

    return {
      x,
      z,
      y,
      radius: Math.hypot(x, z),
      row: THREE.MathUtils.clamp(
        Math.floor(y * rows), 0, rows - 1
      ),
      bin: Math.floor(
        angle / (Math.PI * 2) * bins
      ) % bins,
    };
  }

  // Sample the existing fitted torso.
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');

    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i);
      const c = coordinates(point);

      if (c.y < 0.50 || c.y > 0.77) continue;
      if (Math.abs(c.x) > H * 0.15) continue;

      envelope[c.row][c.bin] = Math.max(
        envelope[c.row][c.bin],
        c.radius
      );
    }
  }

  const strength = {
    snug: 0.35,
    regular: 0.65,
    relaxed: 0.85,
    oversized: 1.0,
  }[preference] ?? 0.65;

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');

    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i);

      const c = coordinates(point);

      if (c.y < 0.50 || c.y > 0.76) continue;
      if (c.radius < 0.0001) continue;

      const torsoWeight =
        1 - smoothstep(
          H * 0.12,
          H * 0.17,
          Math.abs(c.x)
        );

      const upperProtection =
        1 - smoothstep(0.70, 0.76, c.y);

      let target = c.radius;

      const firstRow = Math.max(
        c.row,
        Math.floor(0.60 * rows)
      );

      const lastRow = Math.floor(0.74 * rows);

      // Bridge inward waist contours using the
      // existing upper-torso fabric envelope.
      for (let r = firstRow; r <= lastRow; r++) {
        for (let offset = -2; offset <= 2; offset++) {
          const b = (c.bin + offset + bins) % bins;

          target = Math.max(
            target,
            envelope[r][b]
          );
        }
      }

      const displacement = Math.min(
        Math.max(0, target - c.radius),
        0.035
      ) * strength * torsoWeight * upperProtection;

      point.x += c.x / c.radius * displacement;
      point.z += c.z / c.radius * displacement;

      pos.setXYZ(i, point.x, point.y, point.z);
    }

    pos.needsUpdate = true;

    geo.deleteAttribute('tangent');
    smoothSurfaceNormals(geo);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }

  return group;
}
