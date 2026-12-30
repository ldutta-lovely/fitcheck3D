import * as THREE from 'three';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

export function buildGarmentWaistband(
  pelvis,
  {
    height = 0.025,
    thickness = 0.003,
    rows = 6,
  } = {}
) {
  const metadata = pelvis?.userData?.pelvisLoft;

  if (
    !metadata ||
    !Number.isFinite(height) ||
    height <= 0 ||
    height > 0.05 ||
    !Number.isFinite(thickness) ||
    thickness < 0 ||
    thickness > 0.01 ||
    !Number.isInteger(rows) ||
    rows < 3 ||
    rows > 32
  ) {
    throw new Error('Invalid waistband options');
  }

  const boundary = metadata.upperBoundary;

  if (
    !Array.isArray(boundary) ||
    boundary.length < 16
  ) {
    throw new Error('Invalid waistband boundary');
  }

  const source = pelvis.getAttribute('position');

  const positions = Array.from(source.array);
  const indices = Array.from(pelvis.index.array);

  const uvs = Array.from(
    pelvis.getAttribute('uv').array
  );

  const segments = boundary.length;

  const points = boundary.map(
    id => new THREE.Vector3()
      .fromBufferAttribute(source, id)
  );

  const center = new THREE.Vector3();

  for (const point of points) {
    center.add(point);
  }

  center.divideScalar(segments);

  let previous = [...boundary];

  for (let row = 1; row <= rows; row++) {
    const t = row / rows;

    const expansion =
      thickness * Math.sin(Math.PI * t);

    const current = [];

    for (let i = 0; i < segments; i++) {
      const point = points[i];

      const dx = point.x - center.x;
      const dz = point.z - center.z;

      const radius = Math.hypot(dx, dz);

      if (radius < 1e-6) {
        throw new Error('Invalid waistband radius');
      }

      const id = positions.length / 3;

      positions.push(
        point.x + dx / radius * expansion,
        point.y + height * t,
        point.z + dz / radius * expansion
      );

      uvs.push(i / segments, 1 + t * 0.05);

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
        `Invalid waistband topology: ${
          JSON.stringify(topology)
        }`
      );
    }

    geometry.userData.waistband = {
      height,
      thickness,
      rows,
      radialSegments: segments,
      upperBoundary: previous,
      waistY: center.y + height,
      topology,
      waistbandConstructed: true,
      clearanceValidated: false,
      completeGarment: false,
    };

    return geometry;

  } catch (error) {
    geometry.dispose();
    throw error;
  }
}
