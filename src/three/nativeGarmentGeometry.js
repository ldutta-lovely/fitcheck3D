import * as THREE from 'three';

import {
  extractBodyProfile,
  sampleRadialEnvelopes,
} from './bodyProfile';

/**
 * Construct an independent garment surface from
 * measured anatomical cross-sections.
 */
export function buildSectionGarment(
  sections,
  {
    clearance = 0.015,
    radialSegments = 64,
    material = null,
  } = {}
) {
  if (!sections || sections.length < 2) {
    return null;
  }

  const rings = [...sections].sort(
    (a, b) => a.y - b.y
  );

  const positions = [];
  const uvs = [];
  const indices = [];

  const stride = radialSegments + 1;

  for (let row = 0; row < rings.length; row++) {
    const section = rings[row];

    // A conservative ellipse encloses the measured
    // rectangular cross-section.
    const radiusX =
      section.radiusX * Math.SQRT2 + clearance;

    const radiusZ =
      section.radiusZ * Math.SQRT2 + clearance;

    for (let col = 0; col <= radialSegments; col++) {
      const u = col / radialSegments;
      const angle = u * Math.PI * 2;

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      let x;
      let z;

      if (
        Array.isArray(section.radii) &&
        section.radii.length === radialSegments
      ) {
        const radius =
          section.radii[col % radialSegments] +
          clearance;

        x = section.centerX + cos * radius;
        z = section.centerZ + sin * radius;
      } else {
        x = section.centerX + cos * radiusX;
        z = section.centerZ + sin * radiusZ;
      }

      positions.push(x, section.y, z);

      uvs.push(
        u,
        row / (rings.length - 1)
      );
    }
  }

  for (let row = 0; row < rings.length - 1; row++) {
    for (let col = 0; col < radialSegments; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(uvs, 2)
  );

  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Synchronize normals at the circular UV seam.
  const normals = geometry.getAttribute('normal');
  const normal = new THREE.Vector3();
  const other = new THREE.Vector3();

  for (let row = 0; row < rings.length; row++) {
    const first = row * stride;
    const last = first + radialSegments;

    normal.fromBufferAttribute(normals, first);
    other.fromBufferAttribute(normals, last);

    normal.add(other).normalize();

    normals.setXYZ(
      first, normal.x, normal.y, normal.z
    );

    normals.setXYZ(
      last, normal.x, normal.y, normal.z
    );
  }

  normals.needsUpdate = true;

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const garmentMaterial = material ||
    new THREE.MeshStandardMaterial({
      color: 0x30343b,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
    });

  return new THREE.Mesh(
    geometry,
    garmentMaterial
  );
}

/**
 * Build preliminary independent base garments.
 *
 * Returns null if a native body profile is unavailable.
 */
export function buildNativeModestyGarments(
  wrapper,
  metrics
) {
  const profile = extractBodyProfile(wrapper);

  if (!profile) return null;

  const group = new THREE.Group();
  group.name = 'native-independent-modesty';

  const addGarment = (
    name,
    region,
    start,
    end,
    clearance
  ) => {
    const sections = sampleRadialEnvelopes(
      profile,
      region,
      start,
      end,
      32,
      64
    );

    const garment = buildSectionGarment(
      sections,
      { clearance }
    );

    if (!garment) return;

    garment.name = name;
    group.add(garment);
  };

  if (metrics.gender === 'female') {
    addGarment(
      'native-base-top',
      'torso',
      0.65,
      0.78,
      0.018
    );
  }

  addGarment(
    'native-base-waist',
    'pelvis',
    0.45,
    0.59,
    0.020
  );

  addGarment(
    'native-base-left-leg',
    'leftLeg',
    0.34,
    0.48,
    0.015
  );

  addGarment(
    'native-base-right-leg',
    'rightLeg',
    0.34,
    0.48,
    0.015
  );

  return group.children.length > 0
    ? group
    : null;
}
