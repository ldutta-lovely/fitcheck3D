import * as THREE from 'three';

/**
 * Recalculate smooth surface normals while preserving
 * geometry topology and UV coordinates.
 */
export function smoothSurfaceNormals(
  geometry,
  tolerance = 0.000001
) {
  const position = geometry.getAttribute('position');

  if (!position) return 0;

  geometry.computeVertexNormals();

  const normal = geometry.getAttribute('normal');
  const groups = new Map();

  const vector = new THREE.Vector3();
  const average = new THREE.Vector3();

  const inverseTolerance = 1 / tolerance;

  for (let i = 0; i < position.count; i++) {
    const x = Math.round(
      position.getX(i) * inverseTolerance
    );

    const y = Math.round(
      position.getY(i) * inverseTolerance
    );

    const z = Math.round(
      position.getZ(i) * inverseTolerance
    );

    const key = `${x}:${y}:${z}`;

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(i);
  }

  let corrected = 0;

  for (const indices of groups.values()) {
    if (indices.length < 2) continue;

    average.set(0, 0, 0);

    for (const index of indices) {
      vector.fromBufferAttribute(normal, index);
      average.add(vector);
    }

    if (average.lengthSq() < 0.00000001) continue;

    average.normalize();

    for (const index of indices) {
      normal.setXYZ(
        index,
        average.x,
        average.y,
        average.z
      );

      corrected++;
    }
  }

  normal.needsUpdate = true;

  return corrected;
}

// Smooth duplicated GLB vertices using persistent source IDs.
// Unlike position-based welding, this does not merge unrelated
// vertices merely because their coordinates coincide.
export function smoothSourceVertexNormals(
  geometry,
  sourceIds
) {
  const position = geometry.getAttribute('position');

  if (!position || !sourceIds ||
      sourceIds.count !== position.count) {
    throw new Error('Invalid source vertex normal contract');
  }

  geometry.computeVertexNormals();

  const normal = geometry.getAttribute('normal');
  const groups = new Map();

  for (let i = 0; i < sourceIds.count; i++) {
    const id = sourceIds.getX(i);

    if (!Number.isInteger(id) || id < 0) {
      throw new Error('Invalid source vertex ID');
    }

    if (!groups.has(id)) {
      groups.set(id, []);
    }

    groups.get(id).push(i);
  }

  const vector = new THREE.Vector3();
  const average = new THREE.Vector3();

  let corrected = 0;

  for (const indices of groups.values()) {
    if (indices.length < 2) continue;

    average.set(0, 0, 0);

    for (const index of indices) {
      vector.fromBufferAttribute(normal, index);
      average.add(vector);
    }

    if (average.lengthSq() < 0.00000001) continue;

    average.normalize();

    for (const index of indices) {
      normal.setXYZ(
        index,
        average.x,
        average.y,
        average.z
      );

      corrected++;
    }
  }

  normal.needsUpdate = true;

  return corrected;
}
