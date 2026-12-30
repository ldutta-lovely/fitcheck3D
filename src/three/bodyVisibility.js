import * as THREE from 'three';
import {
  isV3Body,
  findNativeAttribute,
} from './garmentBinding';

const originalIndices = new WeakMap();

export function applyBodyVisibility(mesh, enabled = true) {
  if (!isV3Body(mesh)) return null;

  const geometry = mesh.geometry;

  if (!geometry.index) {
    throw new Error('V3 body requires indexed geometry');
  }

  if (!originalIndices.has(geometry)) {
    originalIndices.set(geometry, {
      index: geometry.index.clone(),
      groups: geometry.groups.map((group) => ({ ...group })),
      drawRange: { ...geometry.drawRange },
    });
  }

  const original = originalIndices.get(geometry);
  const source = original.index;

  if (!enabled) {
    geometry.setIndex(source.clone());
    geometry.clearGroups();

    for (const group of original.groups) {
      geometry.addGroup(
        group.start,
        group.count,
        group.materialIndex
      );
    }

    geometry.setDrawRange(
      original.drawRange.start,
      original.drawRange.count
    );

    mesh.userData.fitCheckMaskEnabled = false;

    return {
      totalTriangles: source.count / 3,
      visibleTriangles: source.count / 3,
      hiddenTriangles: 0,
    };
  }

  const visibility = findNativeAttribute(
    geometry,
    '_FITCHECK_VISIBLE'
  );

  const position = geometry.getAttribute('position');

  if (!visibility || visibility.count !== position.count) {
    throw new Error('Missing body visibility contract');
  }

  if (source.count % 3 !== 0) {
    throw new Error('Invalid triangle index count');
  }

  // Current exported bodies contain one material primitive.
  if (original.groups.length > 1) {
    throw new Error('Multiple body material groups unsupported');
  }

  const kept = [];

  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i);
    const b = source.getX(i + 1);
    const c = source.getX(i + 2);

    if (visibility.getX(a) === 1 &&
        visibility.getX(b) === 1 &&
        visibility.getX(c) === 1) {
      kept.push(a, b, c);
    }
  }

  const IndexArray = source.array.constructor;

  geometry.setIndex(
    new THREE.BufferAttribute(
      new IndexArray(kept),
      1
    )
  );

  geometry.clearGroups();

  if (original.groups.length === 1) {
    geometry.addGroup(
      0,
      kept.length,
      original.groups[0].materialIndex
    );
  }

  geometry.setDrawRange(0, kept.length);

  mesh.userData.fitCheckMaskEnabled = true;

  const report = {
    totalTriangles: source.count / 3,
    visibleTriangles: kept.length / 3,
    hiddenTriangles: (source.count - kept.length) / 3,
  };

  mesh.userData.fitCheckVisibilityReport = report;

  return report;
}

/**
 * Return a copy of the complete body triangle index.
 * Independent of the current clothing visibility mask.
 */
export function getFullBodyIndex(mesh) {
  if (!isV3Body(mesh)) return null;

  const geometry = mesh.geometry;
  const original = originalIndices.get(geometry);

  return (
    original?.index ||
    geometry.index
  )?.clone() || null;
}
