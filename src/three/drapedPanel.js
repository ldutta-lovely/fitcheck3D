import { MathUtils, Vector3 } from 'three';
import { sliceMeshContours, sliceMeshSegments } from './bodyCircumference';
import { extractBodyProfile } from './bodyProfile';
import { getFullBodyIndex } from './bodyVisibility';
import { buildSectionGarment } from './nativeGarmentGeometry';

const ROWS = 28;
const RADIAL_SEGMENTS = 64;
const HIP_LEVEL = 0.53;

function readLayerSurfaces(group) {
  const surfaces = [];
  group?.traverse(mesh => {
    const position = mesh.geometry?.getAttribute('position');
    if (!mesh.isMesh || !position) return;
    const points = Array.from({ length: position.count }, (_, index) =>
      new Vector3().fromBufferAttribute(position, index));
    const indices = mesh.geometry.index?.array
      ?? Array.from({ length: points.length }, (_, index) => index);
    surfaces.push({ points, indices });
  });
  return surfaces;
}

function bodySection(profile, indices, y) {
  const { contours } = sliceMeshContours(profile.points, indices, y + 1e-7);
  if (!contours.length) return null;
  const centerX = profile.center.x;
  const central = contours.filter(contour => contour.minX < centerX && contour.maxX > centerX)
    .sort((a, b) => b.area - a.area)[0];
  // Below the crotch the nearest contour on each side is the corresponding leg.
  // The arms can also cross this slice and must stay outside the garment.
  const closestLeft = contours.filter(contour => contour.maxX <= centerX)
    .sort((a, b) => b.maxX - a.maxX)[0];
  const closestRight = contours.filter(contour => contour.minX >= centerX)
    .sort((a, b) => a.minX - b.minX)[0];
  const points = central ? central.points : [...(closestLeft?.points ?? []), ...(closestRight?.points ?? [])];
  if (points.length < 3) return null;

  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minZ = Math.min(...points.map(point => point.z));
  const maxZ = Math.max(...points.map(point => point.z));
  return {
    points,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    radiusX: (maxX - minX) / 2,
    radiusZ: (maxZ - minZ) / 2,
  };
}

export function buildDrapedPanel(wrapper, body, {
  hemY, waistY, flare, clearanceAt, material, underlayer = null,
}) {
  const profile = extractBodyProfile(wrapper);
  const index = getFullBodyIndex(body);
  if (!profile || !index) return null;
  const hipY = profile.bounds.min.y + HIP_LEVEL * profile.height;
  const hip = bodySection(profile, index.array, hipY);
  if (!hip) return null;

  const heightRange = waistY - hemY;
  const layerSampleOffset = heightRange / ROWS * 0.7;
  const sections = [];
  const layerSurfaces = readLayerSurfaces(underlayer);
  for (let row = 0; row <= ROWS; row++) {
    const y = hemY + (heightRange * row) / ROWS;
    const measured = bodySection(profile, index.array, y);
    if (!measured) return null;

    const flareWeight = MathUtils.smoothstep(hipY - y, 0, Math.max(0.01, hipY - hemY));
    const hipBlend = MathUtils.smoothstep(hipY - y, 0, profile.height * 0.035);
    const centerX = MathUtils.lerp(measured.centerX, hip.centerX, hipBlend);
    const centerZ = MathUtils.lerp(measured.centerZ, hip.centerZ, hipBlend);
    // Keep the cloth from following the indentation between the legs or narrowing below the hips.
    const radiusX = Math.max(measured.radiusX, y <= hipY ? hip.radiusX : 0, 0.01);
    const radiusZ = Math.max(measured.radiusZ, y <= hipY ? hip.radiusZ : 0, 0.01);
    const radiusRatio = point => Math.hypot((point.x - centerX) / radiusX, (point.z - centerZ) / radiusZ);
    const enclosure = Math.max(1, ...measured.points.map(radiusRatio));
    // Sample the rendered underlayer around each ring, including open waistband edges.
    const layerEnclosure = Math.max(0, ...layerSurfaces.flatMap(({ points, indices }) =>
      [-layerSampleOffset, 0, layerSampleOffset].flatMap(offset =>
        sliceMeshSegments(points, indices, y + offset).flat().map(radiusRatio))));
    const allowance = clearanceAt(y) + flareWeight * flare;
    // A narrow rolled edge helps the even lower boundary read as a hem.
    const hemRoll = 0.0025 * (1 - MathUtils.smoothstep(y - hemY, 0, 0.012));
    const radii = Array.from({ length: RADIAL_SEGMENTS }, (_, segment) => {
      const angle = (segment / RADIAL_SEGMENTS) * Math.PI * 2;
      const ellipseRadius = 1 / Math.hypot(Math.cos(angle) / radiusX, Math.sin(angle) / radiusZ);
      const bodyRadius = enclosure * ellipseRadius + allowance;
      const layerRadius = layerEnclosure * ellipseRadius + 0.016;
      return Math.max(bodyRadius, layerRadius) + hemRoll;
    });
    sections.push({ y, centerX, centerZ, radiusX, radiusZ, radii });
  }

  // A panel may widen below the hips, but it must not fold back into the space between the legs.
  for (let row = sections.length - 2; row >= 0; row--) {
    if (sections[row + 1].y > hipY) continue;
    sections[row].radii = sections[row].radii.map((radius, segment) =>
      Math.max(radius, sections[row + 1].radii[segment]));
  }

  const mesh = buildSectionGarment(sections, { radialSegments: RADIAL_SEGMENTS, clearance: 0, material });
  if (mesh) {
    mesh.name = 'garment-panel';
    mesh.userData.sections = sections;
  }
  return mesh;
}

export function clearDrapedPanel(point, panel, gap, transition = 0.022) {
  const sections = panel.userData.sections;
  const first = sections[0].y;
  const last = sections.at(-1).y;
  const fade = MathUtils.smoothstep(point.y, first - transition, first)
    * (1 - MathUtils.smoothstep(point.y, last, last + transition));
  if (fade === 0) return;

  const row = MathUtils.clamp((point.y - first) / (last - first), 0, 1) * (sections.length - 1);
  const lower = sections[Math.floor(row)];
  const upper = sections[Math.ceil(row)];
  const fraction = row % 1;
  const centerX = MathUtils.lerp(lower.centerX, upper.centerX, fraction);
  const centerZ = MathUtils.lerp(lower.centerZ, upper.centerZ, fraction);
  const dx = point.x - centerX;
  const dz = point.z - centerZ;
  const radius = Math.hypot(dx, dz);
  if (radius < 1e-6) return;

  const circle = Math.PI * 2;
  const segment = MathUtils.euclideanModulo(Math.atan2(dz, dx), circle) / circle * RADIAL_SEGMENTS;
  const left = Math.floor(segment);
  const right = (left + 1) % RADIAL_SEGMENTS;
  const lowerRadius = MathUtils.lerp(lower.radii[left], lower.radii[right], segment % 1);
  const upperRadius = MathUtils.lerp(upper.radii[left], upper.radii[right], segment % 1);
  const targetRadius = MathUtils.lerp(lowerRadius, upperRadius, fraction) + gap;
  const scale = 1 + Math.max(0, targetRadius / radius - 1) * fade;
  point.x = centerX + dx * scale;
  point.z = centerZ + dz * scale;
}
