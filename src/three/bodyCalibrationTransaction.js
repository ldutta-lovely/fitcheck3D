import {
  smoothSurfaceNormals,
  smoothSourceVertexNormals,
} from './surfaceNormals';

import {
  findNativeAttribute,
} from './garmentBinding';

import {
  getFullBodyIndex,
} from './bodyVisibility';

function snapshotGeometry(mesh) {
  const geometry = mesh.geometry;

  return {
    position: geometry.getAttribute('position'),
    normal: geometry.getAttribute('normal'),
    tangent: geometry.getAttribute('tangent'),
    boundingBox: geometry.boundingBox,
    boundingSphere: geometry.boundingSphere,
  };
}

function restoreAttribute(geometry, name, attribute) {
  if (attribute) {
    geometry.setAttribute(name, attribute);
  } else {
    geometry.deleteAttribute(name);
  }
}

function restoreGeometry(mesh, snapshot) {
  const geometry = mesh.geometry;

  restoreAttribute(
    geometry, 'position', snapshot.position
  );

  restoreAttribute(
    geometry, 'normal', snapshot.normal
  );

  restoreAttribute(
    geometry, 'tangent', snapshot.tangent
  );

  geometry.boundingBox = snapshot.boundingBox;
  geometry.boundingSphere = snapshot.boundingSphere;
}

function prepareGeometry(mesh, candidate, isBody) {
  const original = mesh.geometry;
  const position = original.getAttribute('position');

  if (
    !candidate?.position ||
    candidate.position.count !== position.count ||
    candidate.position.itemSize !== 3
  ) {
    throw new Error('Invalid calibration position buffer');
  }

  if (
    !Array.from(candidate.position.array)
      .every(Number.isFinite)
  ) {
    throw new Error('Non-finite calibration coordinates');
  }

  const geometry = original.clone();

  try {
    geometry.setAttribute(
      'position',
      candidate.position.clone()
    );

    geometry.deleteAttribute('tangent');

    // Reconstruct body normals using the complete
    // topology rather than only visible triangles.
    if (isBody) {
      const fullIndex = getFullBodyIndex(mesh);

      if (fullIndex) {
        geometry.setIndex(fullIndex);
      }
    }

    const sourceIds = findNativeAttribute(
      geometry,
      '_FITCHECK_ID'
    );

    if (!isBody && sourceIds) {
      smoothSourceVertexNormals(
        geometry,
        sourceIds
      );
    } else {
      smoothSurfaceNormals(geometry);
    }

    const normal = geometry.getAttribute('normal');

    if (
      !normal ||
      !Array.from(normal.array).every(Number.isFinite)
    ) {
      throw new Error('Invalid calibrated normals');
    }

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    return {
      position: geometry.getAttribute('position'),
      normal,
      boundingBox: geometry.boundingBox,
      boundingSphere: geometry.boundingSphere,
    };
  } finally {
    geometry.dispose();
  }
}

function applyGeometry(mesh, prepared) {
  const geometry = mesh.geometry;

  geometry.setAttribute(
    'position',
    prepared.position
  );

  geometry.setAttribute(
    'normal',
    prepared.normal
  );

  geometry.deleteAttribute('tangent');

  geometry.boundingBox = prepared.boundingBox;
  geometry.boundingSphere = prepared.boundingSphere;
}

export function beginCalibrationTransaction(
  avatar,
  candidate
) {
  if (
    !avatar?.body ||
    !avatar?.garment ||
    avatar.body.geometry === avatar.garment.geometry
  ) {
    throw new Error('Invalid calibration geometry pair');
  }

  const body = avatar.body;
  const garment = avatar.garment;

  const originalBody = snapshotGeometry(body);
  const originalGarment = snapshotGeometry(garment);

  // Prepare both candidates before changing either mesh.
  const preparedBody = prepareGeometry(
    body,
    candidate.body,
    true
  );

  const preparedGarment = prepareGeometry(
    garment,
    candidate.garment,
    false
  );

  const independent = (
    candidate.independentGarments || []
  ).map(({ mesh, candidate: positions }) => ({
    mesh,
    original: snapshotGeometry(mesh),
    prepared: prepareGeometry(mesh, positions, false),
  }));

  let state = 'active';

  try {
    applyGeometry(body, preparedBody);
    applyGeometry(garment, preparedGarment);

    for (const entry of independent) {
      applyGeometry(entry.mesh, entry.prepared);
    }
  } catch (error) {
    restoreGeometry(body, originalBody);
    restoreGeometry(garment, originalGarment);

      for (const entry of independent) {
        restoreGeometry(entry.mesh, entry.original);
      }
    throw error;
  }

  return {
    get state() {
      return state;
    },

    rollback() {
      if (state !== 'active') {
        return false;
      }

      restoreGeometry(body, originalBody);
      restoreGeometry(garment, originalGarment);

      for (const entry of independent) {
        restoreGeometry(entry.mesh, entry.original);
      }

      state = 'rolled-back';

      return true;
    },

    commit() {
      if (state !== 'active') {
        return false;
      }

      state = 'committed';

      return true;
    },
  };
}
