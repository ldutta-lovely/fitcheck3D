import * as THREE from 'three';
import { getFullBodyIndex } from './bodyVisibility';

export const BODY_MEASUREMENT_LEVELS = Object.freeze({
  chest: 0.73,
  waist: 0.61,
  hip: 0.53,
});

const EPSILON = 1e-7;
const WELD_TOLERANCE = 1e-5;

/**
 * Intersect a triangle with a horizontal plane.
 */
function intersectTriangle(a, b, c, y) {
  const vertices = [a, b, c];
  const intersections = [];

  for (let i = 0; i < 3; i++) {
    const start = vertices[i];
    const end = vertices[(i + 1) % 3];

    const d1 = start.y - y;
    const d2 = end.y - y;

    if (
      (d1 < 0 && d2 >= 0) ||
      (d2 < 0 && d1 >= 0)
    ) {
      const t = d1 / (d1 - d2);

      intersections.push({
        x: start.x + (end.x - start.x) * t,
        z: start.z + (end.z - start.z) * t,
      });
    }
  }

  if (intersections.length !== 2) return null;

  const [p, q] = intersections;

  if (
    Math.hypot(p.x - q.x, p.z - q.z) <
    EPSILON
  ) {
    return null;
  }

  return intersections;
}

/**
 * Reconstruct closed contours from intersection segments.
 */
export function reconstructContours(segments) {
  const nodes = new Map();
  const edges = new Set();

  const keyFor = (point) => [
    Math.round(point.x / WELD_TOLERANCE),
    Math.round(point.z / WELD_TOLERANCE),
  ].join(':');

  function addNode(point) {
    const key = keyFor(point);

    if (!nodes.has(key)) {
      nodes.set(key, {
        point,
        neighbours: new Set(),
      });
    }

    return key;
  }

  for (const [a, b] of segments) {
    const ka = addNode(a);
    const kb = addNode(b);

    if (ka === kb) continue;

    const edge = [ka, kb].sort().join('|');

    if (edges.has(edge)) continue;

    edges.add(edge);

    nodes.get(ka).neighbours.add(kb);
    nodes.get(kb).neighbours.add(ka);
  }

  const visited = new Set();
  const contours = [];
  let rejectedComponents = 0;

  for (const start of nodes.keys()) {
    if (visited.has(start)) continue;

    const component = [];
    const queue = [start];

    visited.add(start);

    while (queue.length) {
      const current = queue.pop();

      component.push(current);

      for (
        const neighbour of
        nodes.get(current).neighbours
      ) {
        if (!visited.has(neighbour)) {
          visited.add(neighbour);
          queue.push(neighbour);
        }
      }
    }

    if (
      component.length < 3 ||
      component.some(
        (key) => nodes.get(key).neighbours.size !== 2
      )
    ) {
      rejectedComponents++;
      continue;
    }

    const points = [];
    let current = start;
    let previous = null;

    do {
      const node = nodes.get(current);

      points.push(node.point);

      const next = [...node.neighbours].find(
        (key) => key !== previous
      );

      previous = current;
      current = next;
    } while (
      current !== start &&
      current !== undefined &&
      points.length <= component.length
    );

    if (
      current !== start ||
      points.length !== component.length
    ) {
      rejectedComponents++;
      continue;
    }

    let perimeter = 0;
    let area = 0;

    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];

      perimeter += Math.hypot(
        a.x - b.x,
        a.z - b.z
      );

      area += a.x * b.z - b.x * a.z;
    }

    contours.push({
      points,
      perimeter,
      area: Math.abs(area) / 2,
      minX: Math.min(...points.map((p) => p.x)),
      maxX: Math.max(...points.map((p) => p.x)),
    });
  }

  return { contours, rejectedComponents };
}

export function sliceMeshSegments(points, indices, y) {
  const segments = [];

  for (let i = 0; i < indices.length; i += 3) {
    const segment = intersectTriangle(
      points[indices[i]],
      points[indices[i + 1]],
      points[indices[i + 2]],
      y
    );

    if (segment) segments.push(segment);
  }

  return segments;
}

export function sliceMeshContours(points, indices, y) {
  return reconstructContours(sliceMeshSegments(points, indices, y));
}

/**
 * Measure a central closed body cross-section.
 * Separate lateral contours are excluded.
 */
export function measureMeshSection(points, indices, y, centerX = 0) {
  const { contours, rejectedComponents } = sliceMeshContours(points, indices, y);

  const centralContours = contours.filter(
    (contour) =>
      contour.minX < centerX &&
      contour.maxX > centerX &&
      contour.area > EPSILON
  );

  if (
    centralContours.length !== 1 ||
    rejectedComponents > 0
  ) {
    return {
      status: 'unavailable',
      circumferenceCm: null,
      contourCount: contours.length,
      rejectedComponents,
    };
  }

  const selected = centralContours[0];

  return {
    status: 'measured',
    circumferenceCm: Number(
      (selected.perimeter * 100).toFixed(1)
    ),
    contourCount: contours.length,
    rejectedComponents,
  };
}

/**
 * Measure the normalized, deformed V3 body.
 * Coordinates are relative to the avatar wrapper.
 */
export function measureAvatarCircumferences(
  wrapper,
  body
) {
  if (!body?.userData.fitCheckVolumeBaked) {
    return null;
  }

  const position = body.geometry.getAttribute('position');
  const index = getFullBodyIndex(body);

  if (!position || !index || index.count % 3 !== 0) {
    return null;
  }

  wrapper.updateWorldMatrix(true, true);

  const matrix = new THREE.Matrix4()
    .multiplyMatrices(
      wrapper.matrixWorld.clone().invert(),
      body.matrixWorld
    );

  const bounds = new THREE.Box3();
  const points = [];

  for (let i = 0; i < position.count; i++) {
    const point = new THREE.Vector3()
      .fromBufferAttribute(position, i)
      .applyMatrix4(matrix);

    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      !Number.isFinite(point.z)
    ) {
      return null;
    }

    points.push(point);
    bounds.expandByPoint(point);
  }

  const height = bounds.max.y - bounds.min.y;

  if (!Number.isFinite(height) || height < 0.01) {
    return null;
  }

  const centerX = (
    bounds.min.x + bounds.max.x
  ) / 2;

  const measurements = {};

  for (
    const [region, level] of
    Object.entries(BODY_MEASUREMENT_LEVELS)
  ) {
    // Tiny offset reduces exact vertex-plane coincidences.
    const y = bounds.min.y + height * level + EPSILON;

    measurements[region] = {
      normalizedHeight: level,
      ...measureMeshSection(
        points,
        index.array,
        y,
        centerX
      ),
    };
  }

  return {
    source: 'v3-mesh-cross-section',
    heightCm: Number((height * 100).toFixed(1)),
    measurements,
  };
}
