import * as THREE from 'three';
import {
  smoothSurfaceNormals,
  smoothSourceVertexNormals,
} from './surfaceNormals';
import {
  isNativeBody,
  isV3Body,
  collectV3Avatar,
  findNativeAttribute,
} from './garmentBinding';

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

function smoothstep(min, max, value) {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

function band(value, start, peakStart, peakEnd, end) {
  return (
    smoothstep(start, peakStart, value) *
    (1 - smoothstep(peakEnd, end, value))
  );
}

// Continuous anatomical expansion profile.
function sampleTorsoProfile(y, knots) {
  if (y <= knots[0][0]) {
    return knots[0].slice(1);
  }

  for (let i = 1; i < knots.length; i++) {
    const previous = knots[i - 1];
    const current = knots[i];

    if (y <= current[0]) {
      const t = smoothstep(
        previous[0], current[0], y
      );

      return previous.slice(1).map(
        (value, index) =>
          value + (
            current[index + 1] - value
          ) * t
      );
    }
  }

  return knots[knots.length - 1].slice(1);
}

export function isNativeFitCheckAvatar(mesh) {
  return isNativeBody(mesh);
}

function classifyRegion(point, bounds, height) {
  const y = (point.y - bounds.min.y) / height;
  const centerX = (bounds.min.x + bounds.max.x) / 2;
  const x = (point.x - centerX) / height;
  const side = x < 0 ? 'left' : 'right';

  if (y < 0.49) {
    return `${side}Leg`;
  }

  const armBoundary =
    0.095 + 0.055 * smoothstep(0.48, 0.82, y);

  if (
    y > 0.40 &&
    y < 0.83 &&
    Math.abs(x) > armBoundary
  ) {
    return `${side}Arm`;
  }

  return 'torso';
}

function buildSliceProfiles(points, regions, bounds, height) {
  const profiles = new Map();
  const sliceCount = 100;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const region = regions[i];

    const y = (point.y - bounds.min.y) / height;

    const slice = clamp(
      Math.floor(y * sliceCount),
      0,
      sliceCount - 1
    );

    const key = `${region}:${slice}`;

    if (!profiles.has(key)) {
      profiles.set(key, {
        minX: Infinity,
        maxX: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      });
    }

    const profile = profiles.get(key);

    profile.minX = Math.min(profile.minX, point.x);
    profile.maxX = Math.max(profile.maxX, point.x);
    profile.minZ = Math.min(profile.minZ, point.z);
    profile.maxZ = Math.max(profile.maxZ, point.z);
  }

  return profiles;
}

function localCenter(profiles, region, y, fallback) {
  const slice = clamp(y * 100 - 0.5, 0, 99);
  const nearest = Math.floor(slice);

  let sumX = 0;
  let sumZ = 0;
  let totalWeight = 0;

  for (let offset = -6; offset <= 6; offset++) {
    const index = nearest + offset;
    const profile = profiles.get(`${region}:${index}`);

    if (!profile) continue;

    const distance = Math.abs(index - slice);

    const weight =
      1 - smoothstep(0, 6, distance);

    sumX += (
      (profile.minX + profile.maxX) / 2
    ) * weight;

    sumZ += (
      (profile.minZ + profile.maxZ) / 2
    ) * weight;

    totalWeight += weight;
  }

  if (totalWeight < 0.000001) return fallback;

  return {
    x: sumX / totalWeight,
    z: sumZ / totalWeight,
  };
}

function anatomicalWeights(point, bounds, height) {
  const y = (point.y - bounds.min.y) / height;

  const centerX =
    (bounds.min.x + bounds.max.x) / 2;

  const x = (point.x - centerX) / height;
  const absX = Math.abs(x);

  const side = x < 0 ? 'left' : 'right';

  const armBoundary =
    0.095 + 0.055 * smoothstep(0.48, 0.82, y);

  const armWeight =
    smoothstep(
      armBoundary - 0.025,
      armBoundary + 0.035,
      absX
    ) *
    band(y, 0.40, 0.49, 0.76, 0.85);

  const legWeight =
    (1 - smoothstep(0.44, 0.54, y)) *
    (1 - armWeight);

  const torsoWeight =
    Math.max(0, 1 - armWeight - legWeight);

  const rightWeight = smoothstep(-0.025, 0.025, x);

  return [
    ['torso', torsoWeight],
    ['leftLeg', legWeight * (1 - rightWeight)],
    ['rightLeg', legWeight * rightWeight],
    [`${side}Arm`, armWeight],
  ];
}

export function applyNativeBodyVolume(root, metrics) {
  root.updateMatrixWorld(true);

  let processed = 0;

  root.traverse((mesh) => {
    if (!isNativeFitCheckAvatar(mesh)) return;
    if (mesh.userData.fitCheckVolumeBaked) return;

    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');

    if (!position) return;

    const morphs = geometry.morphAttributes.position || [];
    const influences = mesh.morphTargetInfluences || [];

    const worldMatrix = mesh.matrixWorld.clone();
    const inverseMatrix = worldMatrix.clone().invert();

    const point = new THREE.Vector3();
    const base = new THREE.Vector3();
    const delta = new THREE.Vector3();

    const points = [];
    const bounds = new THREE.Box3();

    // Bake the native MPFB2 morphs first.
    for (let i = 0; i < position.count; i++) {
      base.fromBufferAttribute(position, i);
      point.copy(base);

      for (let m = 0; m < morphs.length; m++) {
        const influence = influences[m] || 0;

        if (Math.abs(influence) < 0.000001) continue;

        delta.fromBufferAttribute(morphs[m], i);

        if (!geometry.morphTargetsRelative) {
          delta.sub(base);
        }

        point.addScaledVector(delta, influence);
      }

      point.applyMatrix4(worldMatrix);

      points.push(point.clone());
      bounds.expandByPoint(point);
    }

    const height = bounds.max.y - bounds.min.y;

    if (!Number.isFinite(height) || height < 0.01) {
      return;
    }

    const center = bounds.getCenter(new THREE.Vector3());

    const regions = points.map((p) =>
      classifyRegion(p, bounds, height)
    );

    const profiles = buildSliceProfiles(
      points, regions, bounds, height
    );

    const bmi = Number.isFinite(metrics.bmi)
      ? metrics.bmi
      : 21.5;

    const heavy = smoothstep(21.5, 50, bmi);
    const lean = 1 - smoothstep(13, 21.5, bmi);

    const radii = metrics.radiiScale || {};

    const regional = (name) => {
      const value = radii[name];

      return Number.isFinite(value)
        ? clamp(value - 1, -0.35, 0.85)
        : 0;
    };

    // Reuse the body-derived field for fitted clothing.
    const deformPoint = (point) => {
      const y = (point.y - bounds.min.y) / height;
      const weights = anatomicalWeights(
        point, bounds, height
      );

      let displacementX = 0;
      let displacementZ = 0;

      for (const [region, influence] of weights) {
        if (influence < 0.000001) continue;

        const local = localCenter(
          profiles, region, y, center
        );

        let width = 0;
        let depth = 0;

      if (region === 'torso') {
        // Each knot defines:
        // height, width, depth, chest, waist, hip, lean.
        const [
          widthFactor,
          depthFactor,
          chestFactor,
          waistFactor,
          hipFactor,
          leanFactor,
        ] = sampleTorsoProfile(y, [
          [0.40, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00],
          [0.47, 0.16, 0.18, 0.00, 0.00, 0.70, 0.60],
          [0.52, 0.24, 0.27, 0.00, 0.20, 0.85, 1.00],
          [0.58, 0.30, 0.35, 0.00, 0.85, 0.25, 1.00],
          [0.64, 0.28, 0.32, 0.20, 0.80, 0.00, 1.00],
          [0.70, 0.20, 0.23, 0.80, 0.20, 0.00, 1.00],
          [0.75, 0.14, 0.16, 1.00, 0.00, 0.00, 0.80],
          [0.79, 0.07, 0.08, 0.45, 0.00, 0.00, 0.40],
          [0.85, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00],
        ]);

        const chestAdjustment =
          regional('chest') * chestFactor;

        const waistAdjustment =
          regional('waist') * waistFactor;

        const hipAdjustment =
          regional('hip') * hipFactor;

        width =
          heavy * widthFactor * 0.85 +
          chestAdjustment * 0.18 +
          waistAdjustment * 0.22 +
          hipAdjustment * 0.20 -
          lean * 0.06 * leanFactor;

        depth =
          heavy * depthFactor * 0.80 +
          chestAdjustment * 0.18 +
          waistAdjustment * 0.25 +
          hipAdjustment * 0.20 -
          lean * 0.08 * leanFactor;

      } else if (region.endsWith('Leg')) {
        const thigh = band(
          y, 0.19, 0.31, 0.43, 0.53
        );

        const calf = band(
          y, 0.06, 0.12, 0.21, 0.34
        );

        const thighVolume = thigh * (
          heavy * 0.25 +
          regional('thigh') * 0.20 -
          lean * 0.08
        );

        const calfVolume = calf * (
          heavy * 0.15 -
          lean * 0.05
        );

        width = (
          thighVolume + calfVolume
        ) / Math.max(1, thigh + calf);

        depth = width * 0.90;

      } else if (region.endsWith('Arm')) {
        const arm = band(
          y, 0.46, 0.55, 0.73, 0.82
        );

        // Reduce distal arm expansion and protect hands.
        const absX = Math.abs(
          point.x - center.x
        ) / height;

        const handProtection =
          1 - smoothstep(0.30, 0.37, absX);

        const wristTransition =
          smoothstep(0.47, 0.60, y);

        const armVolume =
          arm *
          handProtection *
          wristTransition *
          (
            heavy * 0.14 +
            regional('arm') * 0.12 -
            lean * 0.07
          );

        width = armVolume;
        depth = armVolume;
      }

      const widthScale = clamp(1 + width, 0.85, 1.55);
      const depthScale = clamp(1 + depth, 0.85, 1.60);

        displacementX +=
          (point.x - local.x) *
          (widthScale - 1) *
          influence;

        displacementZ +=
          (point.z - local.z) *
          (depthScale - 1) *
          influence;
      }

      point.x += displacementX;
      point.z += displacementZ;

      return point;
    };

    for (let i = 0; i < points.length; i++) {
      point.copy(points[i]);

      deformPoint(point);

      point.applyMatrix4(inverseMatrix);

      position.setXYZ(i, point.x, point.y, point.z);
    }

    position.needsUpdate = true;

    geometry.morphAttributes = {};
    mesh.updateMorphTargets();

    mesh.morphTargetInfluences = [];
    mesh.morphTargetDictionary = {};

    geometry.deleteAttribute('tangent');

    const correctedNormals =
      smoothSurfaceNormals(geometry);

    mesh.userData.fitCheckCorrectedNormals =
      correctedNormals;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    mesh.userData.fitCheckVolumeBaked = true;
    mesh.userData.fitCheckDeformationVersion = 'localized-v8.4';

    if (isV3Body(mesh)) {
      const avatar = collectV3Avatar(root);

      if (!avatar || avatar.body !== mesh) {
        throw new Error('Invalid V3 deformation pair');
      }

      const garment = avatar.garment;

      if (!garment.userData.fitCheckVolumeBaked) {
        bakeGarmentVolume(garment, deformPoint);
      }

      // Apply the same body-derived field to independent
      // Blender garments without changing native binding.
      root.traverse((extra) => {
        if (!extra.isMesh) return;
        if (!extra.userData.fitCheckIndependentGarment) return;
        if (extra.userData.fitCheckVolumeBaked) return;

        bakeGarmentVolume(extra, deformPoint);
      });
    }

    processed++;
  });

  root.updateMatrixWorld(true);

  return processed;
}


// Bake garment morphs once, then apply only the additional
// anatomical field derived from the already-morphed body.
function bakeGarmentVolume(mesh, deformPoint) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');

  if (!position) {
    throw new Error('Missing garment position attribute');
  }

  const worldMatrix = mesh.matrixWorld.clone();
  const inverseMatrix = worldMatrix.clone().invert();
  const point = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    mesh.getVertexPosition(i, point);

    point.applyMatrix4(worldMatrix);

    deformPoint(point);

    point.applyMatrix4(inverseMatrix);

    if (!Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        !Number.isFinite(point.z)) {
      throw new Error('Non-finite garment deformation');
    }

    position.setXYZ(i, point.x, point.y, point.z);
  }

  position.needsUpdate = true;

  geometry.morphAttributes = {};

  mesh.updateMorphTargets();

  mesh.morphTargetInfluences = [];
  mesh.morphTargetDictionary = {};

  // Preserve UVs and indices. Rebuild normals after baking.
  geometry.deleteAttribute('tangent');

  const sourceIds = findNativeAttribute(
    geometry,
    '_FITCHECK_ID'
  );

  mesh.userData.fitCheckCorrectedNormals =
    sourceIds
      ? smoothSourceVertexNormals(geometry, sourceIds)
      : smoothSurfaceNormals(geometry);

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  mesh.userData.fitCheckVolumeBaked = true;
  mesh.userData.fitCheckDeformationVersion = 'localized-v8.4-shared';
}
