import * as THREE from 'three';

const EPSILON = 1e-9;

function interpolateVertex(a, b, t) {
  return {
    position: a.position.clone().lerp(b.position, t),
    normal: a.normal.clone().lerp(b.normal, t).normalize(),
  };
}

export function readSurfaceVertex(positions, normals, index) {
  return {
    position: new THREE.Vector3().fromArray(
      positions, index * 3
    ),
    normal: new THREE.Vector3().fromArray(
      normals, index * 3
    ),
  };
}

/**
 * Clips a polygon against a signed-distance boundary.
 * Positive distances represent the retained region.
 */
export function clipPolygon(vertices, distance) {
  if (vertices.length === 0) return [];

  const result = [];

  let previous = vertices[vertices.length - 1];
  let previousDistance = distance(previous.position);

  for (const current of vertices) {
    const currentDistance = distance(current.position);

    const previousInside = previousDistance >= 0;
    const currentInside = currentDistance >= 0;

    if (previousInside !== currentInside) {
      const denominator =
        previousDistance - currentDistance;

      if (Math.abs(denominator) > EPSILON) {
        const t = Math.max(
          0,
          Math.min(1, previousDistance / denominator)
        );

        result.push(
          interpolateVertex(previous, current, t)
        );
      }
    }

    if (currentInside) {
      result.push(current);
    }

    previous = current;
    previousDistance = currentDistance;
  }

  return result;
}

/**
 * Clips a triangle against garment boundaries and
 * triangulates the remaining polygon.
 */
function appendTriangles(polygon, triangles) {
  for (let i = 1; i < polygon.length - 1; i++) {
    const a = polygon[0];
    const b = polygon[i];
    const c = polygon[i + 1];

    const ab = b.position.clone().sub(a.position);
    const ac = c.position.clone().sub(a.position);

    if (ab.cross(ac).lengthSq() < 1e-16) continue;

    triangles.push(a, b, c);
  }
}

export function clipSurfaceTriangle(
  vertices, planes, cutoutPlanes = []
) {
  let polygon = vertices;

  for (const plane of planes) {
    polygon = clipPolygon(polygon, plane);
    if (polygon.length < 3) return [];
  }

  const triangles = [];

  if (cutoutPlanes.length === 0) {
    appendTriangles(polygon, triangles);
    return triangles;
  }

  for (const plane of cutoutPlanes) {
    if (polygon.some(({ position }) => plane(position) < 0)) {
      const outside = clipPolygon(
        polygon, point => -plane(point)
      );

      appendTriangles(outside, triangles);
    }

    polygon = clipPolygon(polygon, plane);

    if (polygon.length < 3) break;
  }

  return triangles;
}
