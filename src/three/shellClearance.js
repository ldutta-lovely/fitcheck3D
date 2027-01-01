import { Box3, DoubleSide, FrontSide, MathUtils, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { createCollisionBody } from './garmentCollision';
import { findNativeAttribute } from './garmentBinding';

const surfaces = new WeakMap();

export function selectLowerBodyTriangles(geometry, heights, cutoff) {
  const ids = findNativeAttribute(geometry, '_FITCHECK_ID');
  const index = geometry.index;
  const vertexAt = index ? offset => index.getX(offset) : offset => offset;
  const parents = new Int32Array(heights.length);
  for (let i = 0; i < parents.length; i++) parents[i] = i;
  const root = id => {
    while (id !== parents[id]) {
      parents[id] = parents[parents[id]];
      id = parents[id];
    }
    return id;
  };
  let foot = 0;
  for (let i = 1; i < heights.length; i++) {
    if (heights[i] < heights[foot]) foot = i;
  }

  const retained = new Uint8Array((index?.count ?? heights.length) / 3);
  for (let face = 0; face < retained.length; face++) {
    const a = vertexAt(face * 3);
    const b = vertexAt(face * 3 + 1);
    const c = vertexAt(face * 3 + 2);
    if (Math.min(heights[a], heights[b], heights[c]) > cutoff) continue;
    retained[face] = 1;
    const component = root(ids.getX(a));
    parents[root(ids.getX(b))] = component;
    parents[root(ids.getX(c))] = component;
  }

  // The legs connect through the pelvis. Arms below the waistband belong to separate components.
  const lowerBody = root(ids.getX(foot));
  for (let face = 0; face < retained.length; face++) {
    if (retained[face] && root(ids.getX(vertexAt(face * 3))) !== lowerBody) retained[face] = 0;
  }
  return retained;
}

export function createShellOffsetLimiter(wrapper, body, slot) {
  const position = body.geometry.getAttribute('position');
  let surface = surfaces.get(body);
  if (!surface || surface.position !== position || surface.version !== position.version) {
    const geometry = createCollisionBody(wrapper, body);
    surface = { position, version: position.version, bvh: new MeshBVH(geometry, { indirect: true }) };
    surfaces.set(body, surface);
  }

  const ray = new Ray();
  const gapShare = slot === 'bottom' ? 0.34 : 0.46;
  return (point, normal, requested) => {
    ray.set(point, normal);
    // Starting on the skin, ignore the near face and bound expansion by the opposing surface.
    const hit = surface.bvh.raycastFirst(ray, FrontSide, 0.0003, requested / gapShare);
    return hit ? Math.min(requested, hit.distance * gapShare) : requested;
  };
}

export function createWaistLayerClearance(underlayer, height, waistY) {
  const colliders = [];
  const waist = new Box3();
  const point = new Vector3();
  const bottom = waistY - 0.10 * height;
  underlayer.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    if (!position?.count) return;
    colliders.push(new MeshBVH(geometry, { indirect: true }));
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index);
      if (point.y >= bottom && point.y <= waistY) waist.expandByPoint(point);
    }
  });
  if (waist.isEmpty()) return null;

  const center = waist.getCenter(new Vector3());
  const ray = new Ray();
  const transition = 0.028;
  const separation = 0.010;
  return point => {
    const blend = MathUtils.smoothstep(point.y, bottom - transition, bottom)
      * (1 - MathUtils.smoothstep(point.y, waistY, waistY + transition));
    if (blend === 0) return;
    const radius = Math.hypot(point.x - center.x, point.z - center.z);
    if (radius < 1e-6) return;
    const x = (point.x - center.x) / radius;
    const z = (point.z - center.z) / radius;
    const reach = height;
    const y = Math.min(point.y, waistY - 0.001);
    ray.origin.set(center.x + x * reach, y, center.z + z * reach);
    ray.direction.set(-x, 0, -z);
    let outerRadius = 0;
    for (const collider of colliders) {
      const hit = collider.raycastFirst(ray, DoubleSide, 0, reach);
      if (hit) outerRadius = Math.max(outerRadius, reach - hit.distance);
    }
    if (outerRadius <= 0) return;
    const expansion = Math.max(0, outerRadius + separation - radius) * blend;
    point.x += x * expansion;
    point.z += z * expansion;
  };
}
