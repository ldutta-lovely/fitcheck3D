import * as THREE from 'three';

import {
  measureRadialEnvelope,
} from './bodyProfile';

import {
  smoothFabricContours,
} from './fabricContours';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

const smoothstep = t => t * t * (3 - 2 * t);

const STYLE_OPTIONS = Object.freeze({
  trousers: {
    waist: 0.595,
    clearance: 0.018,
  },
  palazzo: {
    waist: 0.618,
    clearance: 0.025,
  },
  joggers: {
    waist: 0.595,
    clearance: 0.018,
  },
});

export function buildPelvisLoft(
  branching,
  profile,
  {
    style = 'trousers',
    rows = 24,
  } = {}
) {
  const options = STYLE_OPTIONS[style];

  const metadata =
    branching?.userData?.branchingGarment;

  if (
    !options ||
    !profile ||
    !metadata ||
    !Number.isInteger(rows) ||
    rows < 8 ||
    rows > 128
  ) {
    throw new Error('Invalid pelvis loft options');
  }

  const source =
    branching.getAttribute('position');

  const boundary = metadata.upperBoundary;

  if (!Array.isArray(boundary) ||
      boundary.length < 16) {
    throw new Error('Invalid upper boundary');
  }

  const segments = boundary.length;

  const positions = Array.from(source.array);

  const indices = Array.from(
    branching.index.array
  );

  const uvs = Array.from(
    branching.getAttribute('uv').array
  );

  const originalBoundary = boundary.map(
    id => new THREE.Vector3()
      .fromBufferAttribute(source, id)
  );

  const startY = originalBoundary[0].y;

  const waistY =
    profile.bounds.min.y +
    profile.height * options.waist;

  const pelvisStartY = Math.max(
    startY,
    profile.bounds.min.y +
      profile.height * 0.45
  );

  if (waistY <= pelvisStartY) {
    throw new Error('Invalid pelvis height range');
  }

  const sections = [];

  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);

    const y =
      pelvisStartY +
      (waistY - pelvisStartY) * t;

    const normalizedHeight =
      (y - profile.bounds.min.y) /
      profile.height;

    const section = measureRadialEnvelope(
      profile,
      'pelvis',
      normalizedHeight,
      segments
    );

    if (!section) {
      throw new Error(
        `Missing pelvis contour at row ${row}`
      );
    }

    sections.push(section);
  }

  const contours =
    smoothFabricContours(sections);

  // Determine angular correspondence using the
  // original boundary's starting vertex.
  const first = originalBoundary[0];

  const reference = contours[0];

  const phase = Math.atan2(
    first.z - reference.centerZ,
    first.x - reference.centerX
  );

  function radiusAt(section, angle) {
    const full = Math.PI * 2;

    const wrapped =
      ((angle % full) + full) % full;

    const sample =
      wrapped / full * segments;

    const index = Math.floor(sample);

    const fraction = sample - index;

    const a =
      section.radii[index % segments];

    const b =
      section.radii[(index + 1) % segments];

    return a + (b - a) * fraction;
  }

  let previous = [...boundary];

  const transitionRows = 8;

  const transitionEndY = Math.min(
    waistY - 0.02,
    Math.max(
      pelvisStartY + 0.025,
      startY + 0.06
    )
  );

  if (transitionEndY <= startY) {
    throw new Error('Insufficient transition height');
  }

  function appendRing(points, v) {
    const current = [];

    for (let i = 0; i < segments; i++) {
      const point = points[i];

      const id = positions.length / 3;

      positions.push(
        point.x,
        point.y,
        point.z
      );

      uvs.push(i / segments, v);

      current.push(id);
    }

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;

      const a = previous[i];
      const b = previous[next];
      const c = current[i];
      const d = current[next];

      indices.push(a, c, b, b, c, d);
    }

    previous = current;
  }

  function contourPoint(section, i, y) {
    const angle =
      phase + i / segments * Math.PI * 2;

    const radius =
      radiusAt(section, angle) +
      options.clearance;

    return new THREE.Vector3(
      section.centerX + Math.cos(angle) * radius,
      y,
      section.centerZ + Math.sin(angle) * radius
    );
  }

  function sectionAt(y) {
    const fraction = Math.max(
      0,
      Math.min(
        1,
        (y - pelvisStartY) /
        (waistY - pelvisStartY)
      )
    );

    const index = fraction * (rows - 1);

    const low = Math.floor(index);

    const high = Math.min(
      rows - 1,
      low + 1
    );

    const t = index - low;

    const a = contours[low];
    const b = contours[high];

    return {
      centerX:
        a.centerX + (b.centerX - a.centerX) * t,
      centerZ:
        a.centerZ + (b.centerZ - a.centerZ) * t,
      radii: a.radii.map(
        (radius, i) =>
          radius + (b.radii[i] - radius) * t
      ),
    };
  }

  // Gradually expand the branching boundary.
  for (let row = 1; row <= transitionRows; row++) {
    const t = row / transitionRows;

    const y =
      startY +
      (transitionEndY - startY) * t;

    const section = sectionAt(y);

    const points = originalBoundary.map(
      (point, i) => {
        const target = contourPoint(
          section, i, y
        );

        const result = point.clone().lerp(
          target,
          smoothstep(t)
        );

        result.y = y;

        return result;
      }
    );

    appendRing(
      points,
      (y - startY) / (waistY - startY)
    );
  }

  // Continue the anatomical loft to the waist.
  for (let row = 1; row <= rows; row++) {
    const t = row / rows;

    const y =
      transitionEndY +
      (waistY - transitionEndY) * t;

    const section = sectionAt(y);

    const points = Array.from(
      { length: segments },
      (_, i) => contourPoint(section, i, y)
    );

    appendRing(
      points,
      (y - startY) / (waistY - startY)
    );
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      positions, 3
    )
  );

  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(uvs, 2)
  );

  geometry.setIndex(indices);

  try {
    smoothSurfaceNormals(geometry);

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const topology =
      inspectGarmentTopology(geometry);

    if (!isTrouserTopology(topology)) {
      throw new Error(
        `Invalid pelvis topology: ${
          JSON.stringify(topology)
        }`
      );
    }

    geometry.userData.pelvisLoft = {
      style,
      startY,
      waistY,
      transitionEndY,
      transitionRows,
      loftRows: rows,
      upperBoundary: previous,
      topology,
      waistOpeningConstructed: true,
      clearanceValidated: false,
      completeGarment: false,
    };

    return geometry;

  } catch (error) {
    geometry.dispose();
    throw error;
  }
}
