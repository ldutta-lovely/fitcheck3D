import * as THREE from 'three';

import {
  extractBodyProfile,
  sampleRadialEnvelopes,
} from './bodyProfile';

import {
  smoothFabricContours,
  measureContourRoughness,
} from './fabricContours';

import {
  buildSectionGarment,
} from './nativeGarmentGeometry';

const STYLE_OPTIONS = Object.freeze({
  trousers: {
    hem: 0.065,
    clearance: 0.018,
    flare: 0.004,
  },
  palazzo: {
    hem: 0.065,
    clearance: 0.025,
    flare: 0.018,
  },
  joggers: {
    hem: 0.075,
    clearance: 0.018,
    flare: 0,
  },
});

export function buildIndependentTrouserLegs(
  wrapper,
  {
    style = 'trousers',
    color = '#40454d',
    rows = 32,
    radialSegments = 64,
  } = {}
) {
  const options = STYLE_OPTIONS[style];

  if (!options) {
    throw new Error('Unsupported trouser style');
  }

  if (
    !Number.isInteger(rows) ||
    rows < 8 ||
    rows > 128 ||
    !Number.isInteger(radialSegments) ||
    radialSegments < 16 ||
    radialSegments > 128
  ) {
    throw new Error('Invalid garment resolution');
  }

  const profile = extractBodyProfile(wrapper);

  if (!profile) return null;

  const group = new THREE.Group();

  group.name = 'independent-trouser-legs';

  const reports = [];

  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  try {
    for (const region of ['leftLeg', 'rightLeg']) {
      const original = sampleRadialEnvelopes(
        profile,
        region,
        options.hem,
        0.42,
        rows,
        radialSegments
      );

      if (original.length !== rows) {
        throw new Error(
          `Incomplete contour sampling: ${region}`
        );
      }

      const smoothed = smoothFabricContours(original);

      const sections = smoothed.map(
        (section, index) => {
          const fraction = index / (rows - 1);

          const flare =
            options.flare * (1 - fraction);

          return {
            ...section,
            radii: section.radii.map(
              radius => radius + flare
            ),
          };
        }
      );

      const garment = buildSectionGarment(
        sections,
        {
          clearance: options.clearance,
          radialSegments,
          material,
        }
      );

      if (!garment) {
        throw new Error(
          `Garment construction failed: ${region}`
        );
      }

      garment.name = `independent-${region}`;
      garment.castShadow = true;
      garment.receiveShadow = true;

      group.add(garment);

      reports.push({
        region,
        rings: sections.length,
        radialSegments,
        roughnessBefore:
          measureContourRoughness(original).total,
        roughnessAfter:
          measureContourRoughness(smoothed).total,
        vertices:
          garment.geometry.attributes.position.count,
        triangles:
          garment.geometry.index.count / 3,
      });
    }

    group.userData.fitCheckGarment = {
      version: 'v83-prototype',
      style,
      completeGarment: false,
      regions: reports,
    };

    return group;

  } catch (error) {
    group.traverse(mesh => {
      if (mesh.isMesh) mesh.geometry.dispose();
    });

    material.dispose();

    throw error;
  }
}
