import * as THREE from 'three';
import { isNativeFitCheckAvatar } from './bodyDeformation';

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

/**
 * Extract the actual deformed avatar surface in
 * wrapper-local coordinates.
 */
export function extractBodyProfile(wrapper) {
  wrapper.updateWorldMatrix(true, true);

  const inverseWrapper =
    wrapper.matrixWorld.clone().invert();

  const points = [];
  const bounds = new THREE.Box3();

  const point = new THREE.Vector3();
  const matrix = new THREE.Matrix4();

  wrapper.traverse((mesh) => {
    if (!isNativeFitCheckAvatar(mesh)) return;

    const position =
      mesh.geometry.getAttribute('position');

    if (!position) return;

    matrix.multiplyMatrices(
      inverseWrapper,
      mesh.matrixWorld
    );

    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      point.applyMatrix4(matrix);

      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        !Number.isFinite(point.z)
      ) {
        continue;
      }

      points.push(point.clone());
      bounds.expandByPoint(point);
    }
  });

  if (points.length === 0) return null;

  const height = bounds.max.y - bounds.min.y;

  if (!Number.isFinite(height) || height < 0.01) {
    return null;
  }

  const center = bounds.getCenter(
    new THREE.Vector3()
  );

  return {
    points,
    bounds,
    height,
    center,
    vertexCount: points.length,
  };
}

/**
 * Measure a horizontal band of the avatar.
 *
 * The optional filter allows garment builders to
 * select specific anatomical regions.
 */
export function measureBodySection(
  profile,
  normalizedHeight,
  {
    thickness = 0.015,
    filter = null,
  } = {}
) {
  if (!profile) return null;

  const t = clamp(normalizedHeight, 0, 1);

  const targetY =
    profile.bounds.min.y + t * profile.height;

  const halfThickness =
    Math.max(0.001, thickness) * profile.height;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;

  for (const point of profile.points) {
    if (
      Math.abs(point.y - targetY) > halfThickness
    ) {
      continue;
    }

    if (filter && !filter(point, profile)) {
      continue;
    }

    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);

    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);

    count++;
  }

  if (count < 3) return null;

  return {
    y: targetY,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    radiusX: (maxX - minX) / 2,
    radiusZ: (maxZ - minZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
    minX,
    maxX,
    minZ,
    maxZ,
    sampleCount: count,
  };
}

/**
 * Generate a sequence of body cross-sections
 * for independent garment geometry.
 */
export function sampleBodySections(
  profile,
  start,
  end,
  count = 32,
  options = {}
) {
  const sections = [];

  const steps = Math.max(
    2,
    Math.floor(count)
  );

  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);

    const height =
      start + (end - start) * t;

    const section = measureBodySection(
      profile,
      height,
      options
    );

    if (section) {
      sections.push(section);
    }
  }

  return sections;
}

/**
 * Return normalized coordinates relative to the avatar.
 */
function anatomicalCoordinates(point, profile) {
  return {
    x: (point.x - profile.center.x) / profile.height,
    y: (point.y - profile.bounds.min.y) / profile.height,
    z: (point.z - profile.center.z) / profile.height,
  };
}

/**
 * Approximate anatomical region filters.
 */
export function createAnatomicalFilter(region) {
  return (point, profile) => {
    const { x, y } =
      anatomicalCoordinates(point, profile);

    const absX = Math.abs(x);

    const shoulderTransition = clamp(
      (y - 0.48) / 0.34,
      0,
      1
    );

    const armBoundary =
      0.095 + 0.055 * shoulderTransition;

    switch (region) {
      case 'torso':
        return (
          y >= 0.43 &&
          y <= 0.85 &&
          absX <= armBoundary
        );

      case 'pelvis':
        return (
          y >= 0.43 &&
          y <= 0.62 &&
          absX <= 0.18
        );

      case 'leftLeg':
        return y < 0.49 && x <= 0;

      case 'rightLeg':
        return y < 0.49 && x >= 0;

      case 'leftArm':
        return (
          y >= 0.40 &&
          y <= 0.85 &&
          x < -armBoundary
        );

      case 'rightArm':
        return (
          y >= 0.40 &&
          y <= 0.85 &&
          x > armBoundary
        );

      default:
        return false;
    }
  };
}

/**
 * Measure an individual anatomical region.
 */
export function measureAnatomicalSection(
  profile,
  region,
  normalizedHeight,
  thickness = 0.015
) {
  return measureBodySection(
    profile,
    normalizedHeight,
    {
      thickness,
      filter: createAnatomicalFilter(region),
    }
  );
}

/**
 * Sample anatomical cross-sections for garment lofting.
 */
export function sampleAnatomicalSections(
  profile,
  region,
  start,
  end,
  count = 32
) {
  return sampleBodySections(
    profile,
    start,
    end,
    count,
    {
      thickness: 0.012,
      filter: createAnatomicalFilter(region),
    }
  );
}

/**
 * Extract representative garment fitting landmarks.
 */
export function extractGarmentLandmarks(profile) {
  if (!profile) return null;

  const measure = (region, height) =>
    measureAnatomicalSection(
      profile,
      region,
      height
    );

  return {
    height: profile.height,

    shoulders: measure('torso', 0.80),
    chest: measure('torso', 0.73),
    waist: measure('torso', 0.61),
    hips: measure('pelvis', 0.53),

    leftThigh: measure('leftLeg', 0.40),
    rightThigh: measure('rightLeg', 0.40),

    leftKnee: measure('leftLeg', 0.27),
    rightKnee: measure('rightLeg', 0.27),

    leftCalf: measure('leftLeg', 0.17),
    rightCalf: measure('rightLeg', 0.17),

    leftAnkle: measure('leftLeg', 0.06),
    rightAnkle: measure('rightLeg', 0.06),

    leftUpperArm: measure('leftArm', 0.72),
    rightUpperArm: measure('rightArm', 0.72),

    leftForearm: measure('leftArm', 0.56),
    rightForearm: measure('rightArm', 0.56),
  };
}

/**
 * Measure the radial envelope of an anatomical
 * cross-section using actual avatar vertices.
 */
export function measureRadialEnvelope(
  profile,
  region,
  normalizedHeight,
  radialSegments = 64
) {
  const section = measureAnatomicalSection(
    profile,
    region,
    normalizedHeight,
    0.015
  );

  if (!section) return null;

  const filter = createAnatomicalFilter(region);
  const radii = new Float32Array(radialSegments);

  const thickness = profile.height * 0.015;
  const fullCircle = Math.PI * 2;

  for (const point of profile.points) {
    if (
      Math.abs(point.y - section.y) > thickness
    ) {
      continue;
    }

    if (!filter(point, profile)) continue;

    const dx = point.x - section.centerX;
    const dz = point.z - section.centerZ;

    const radius = Math.hypot(dx, dz);

    let angle = Math.atan2(dz, dx);

    if (angle < 0) angle += fullCircle;

    const index = Math.round(
      angle / fullCircle * radialSegments
    ) % radialSegments;

    radii[index] = Math.max(
      radii[index],
      radius
    );
  }

  // Fill empty angular sectors using neighbouring
  // measured sectors.
  const measured = radii.slice();

  for (let i = 0; i < radialSegments; i++) {
    if (measured[i] > 0) continue;

    let left = 0;
    let right = 0;
    let leftDistance = 0;
    let rightDistance = 0;

    for (let d = 1; d < radialSegments; d++) {
      const index =
        (i - d + radialSegments) % radialSegments;

      if (measured[index] > 0) {
        left = measured[index];
        leftDistance = d;
        break;
      }
    }

    for (let d = 1; d < radialSegments; d++) {
      const index =
        (i + d) % radialSegments;

      if (measured[index] > 0) {
        right = measured[index];
        rightDistance = d;
        break;
      }
    }

    if (left > 0 && right > 0) {
      radii[i] = (
        left * rightDistance +
        right * leftDistance
      ) / (leftDistance + rightDistance);
    } else {
      radii[i] = Math.max(
        left,
        right,
        0.001
      );
    }
  }

  // Smooth the angular envelope without shrinking
  // the measured radial samples.
  const original = radii.slice();

  for (let i = 0; i < radialSegments; i++) {
    const previous =
      original[
        (i - 1 + radialSegments) % radialSegments
      ];

    const next =
      original[(i + 1) % radialSegments];

    radii[i] = Math.max(
      original[i],
      previous * 0.25 +
      original[i] * 0.50 +
      next * 0.25
    );
  }

  return {
    ...section,
    radii: Array.from(radii),
    radialSegments,
  };
}

/**
 * Sample radial contours along an anatomical region.
 */
export function sampleRadialEnvelopes(
  profile,
  region,
  start,
  end,
  rows = 32,
  radialSegments = 64
) {
  const sections = [];

  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);

    const height =
      start + (end - start) * t;

    const section = measureRadialEnvelope(
      profile,
      region,
      height,
      radialSegments
    );

    if (section) sections.push(section);
  }

  return sections;
}
