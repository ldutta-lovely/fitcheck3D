import { mkdir, writeFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import sizeData from '../../scripts/fixtures/day10-size-data.json';
import { loadAuditGlb } from '../../scripts/lib/loadAuditGlb.js';
import { CATALOG_ITEMS, DEFAULT_OUTFITS } from '../data/catalog.js';
import { computeBodyMetrics } from '../utils/bodyMath.js';
import { applyBodyVisibility } from './bodyVisibility.js';
import { createCollisionBody } from './garmentCollision.js';
import { collectV3Avatar } from './garmentBinding.js';
import {
  applyMorphTargets, buildShellGarmentFromModel, cloneGlbScene, normalizeGlbAvatar,
} from './glbAvatar.js';
import { applyRuntimeCalibration } from './runtimeCalibration.js';
import { buildV3Outfit } from './v3Outfit.js';

vi.mock('../utils/textures', async (importOriginal) => ({
  ...await importOriginal(),
  createFabricTexture: () => new THREE.Texture(),
  createFabricBumpTexture: () => new THREE.Texture(),
}));

const heightsCm = [122, 140, 160, 178, 198];
const weightsKg = [35, 55, 75, 100, 125, 150];
const identity = new THREE.Matrix4();
const regions = ['chest', 'waist', 'hip'];

function countIntersections(first, second, height) {
  const counts = [0, 0, 0, 0, 0];
  const center = new THREE.Vector3();
  first.bvhcast(second, identity, {
    intersectsTriangles(a, b) {
      if (!a.intersectsTriangle(b)) return false;
      const y = b.getMidpoint(center).y / height;
      const region = y < 0.30 ? 0 : y < 0.49 ? 1 : y < 0.63 ? 2 : y < 0.78 ? 3 : 4;
      counts[region]++;
      return false;
    },
  });
  return counts;
}

function matchChart(measurements, chart) {
  const fields = chart.slot === 'top' ? ['chest', 'waist'] : ['waist', 'hip'];
  if (fields.some(field => !Number.isFinite(measurements[field]))) {
    return { size: null, status: 'unmeasurable' };
  }
  const row = chart.rows.find(row => fields.every(field =>
    measurements[field] <= row[field + 'Cm'][1]));
  if (!row) return { size: null, status: 'above-chart' };
  const below = fields.filter(field => measurements[field] < chart.rows[0][field + 'Cm'][0]);
  return below.length
    ? { size: null, status: 'below-chart', regions: below }
    : { size: row.size, status: 'within-chart-capacity' };
}

function compareDressSizes(measurements, heightCm) {
  return sizeData.dress.sizes.map(row => {
    const allowanceCm = Object.fromEntries(regions.map(region => {
      const allowance = row[region + 'Cm'] - measurements[region];
      return [region, Number.isFinite(measurements[region]) ? Number(allowance.toFixed(1)) : null];
    }));
    const shortfalls = regions.filter(region => allowanceCm[region] !== null && allowanceCm[region] < 0);
    // Estimate floor clearance using the same shoulder-height reference for each size.
    const estimatedHemCm = Number((0.83 * heightCm - row.frontLengthCm).toFixed(1));
    return { ...row, allowanceCm, shortfalls, estimatedHemCm };
  });
}

function makeSurfaces(group) {
  const surfaces = [];
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    expect(position.count).toBeGreaterThan(2);
    expect(position.array.every(Number.isFinite)).toBe(true);
    surfaces.push(new MeshBVH(geometry, { indirect: true }));
  });
  return surfaces;
}

function inspectOutfit(wrapper, avatar, metrics, selection) {
  const outfit = buildV3Outfit({
    avatar, wrapper, metrics, fitPref: 'regular', selection,
    buildShell: buildShellGarmentFromModel,
  });
  const collisionGeometry = createCollisionBody(wrapper, avatar.body);
  try {
    expect(outfit.userData.fitCheckOutfitMode).toBe('catalog');
    const surfaceBody = new MeshBVH(collisionGeometry, { indirect: true });
    const garments = outfit.children.map(makeSurfaces);
    return {
      body: garments.map(surfaces => surfaces.map(surface =>
        countIntersections(surfaceBody, surface, metrics.heightCm / 100))),
      layers: (garments[1] ?? []).flatMap(outer => garments[0].map(inner =>
        countIntersections(inner, outer, metrics.heightCm / 100))),
    };
  } finally {
    collisionGeometry.dispose();
    dispose(outfit);
  }
}

function dispose(group) {
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
}

describe.each(['female', 'male'])('Day 10 %s stress matrix', (gender) => {
  it('checks every height and weight combination on the native avatar', async () => {
    const gltf = await loadAuditGlb('public/models/' + gender + '.glb');
    const defaults = DEFAULT_OUTFITS[gender];
    const selection = {
      activeOutfitMode: 'separates',
      topItem: CATALOG_ITEMS.find(item => item.id === defaults.topId),
      bottomItem: CATALOG_ITEMS.find(item => item.id === defaults.bottomId),
    };
    const dressItem = CATALOG_ITEMS.find(item => item.id === defaults.dressId);
    const charts = sizeData.charts.filter(chart => chart.gender === gender);
    expect(charts).toHaveLength(2);
    const results = [];
    for (const heightCm of heightsCm) {
      for (const weightKg of weightsKg) {
        const profile = { gender, heightCm, weightKg, shape: 'balanced' };
        const metrics = computeBodyMetrics(profile);
        const root = cloneGlbScene(gltf);
        try {
          applyMorphTargets(root, metrics);
          const avatar = collectV3Avatar(root);
          applyBodyVisibility(avatar.body, true);
          const wrapper = normalizeGlbAvatar(root, heightCm);
          const calibration = applyRuntimeCalibration(wrapper, avatar, metrics);
          expect(calibration.final.heightCm).toBeCloseTo(heightCm, 1);
          const meshCm = Object.fromEntries(regions.map(region => [
            region, calibration.final.measurements[region].circumferenceCm,
          ]));
          const row = {
            ...profile,
            calibration: calibration.status,
            measured: calibration.final.measurements,
            estimates: metrics.measurementsCm,
            chartSizes: charts.map(chart => ({
              brand: chart.brand,
              slot: chart.slot,
              fromMesh: matchChart(meshCm, chart),
              fromEstimate: matchChart(metrics.measurementsCm, chart),
            })),
            separates: inspectOutfit(wrapper, avatar, metrics, selection),
          };
          if (dressItem) {
            row.dress = inspectOutfit(wrapper, avatar, metrics, {
              activeOutfitMode: 'dress', dressItem,
            });
            row.publishedDressSizes = compareDressSizes(meshCm, heightCm);
          }
          results.push(row);
        } finally {
          dispose(root);
        }
      }
    }
    await mkdir('reports/day10', { recursive: true });
    await writeFile('reports/day10/' + gender + '.json', JSON.stringify(results, null, 2) + '\n');
    expect(results).toHaveLength(30);
    for (const row of results) {
      const profile = `${gender} ${row.heightCm} cm / ${row.weightKg} kg`;
      expect(row.separates.layers.flat().every(count => count === 0),
        `Garment layers intersect at ${profile}`).toBe(true);
    }
    const contacts = results.flatMap(row => row.separates.body.flat(2));
    const collisionBudget = gender === 'female' ? 650 : 200;
    expect(contacts.reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(collisionBudget);
    expect(results.some(row => row.chartSizes.some(
      chart => chart.fromEstimate.status === 'above-chart',
    ))).toBe(true);
    if (gender === 'female') {
      for (const row of results) {
        expect(row.dress.body.flat(2).every(count => count === 0),
          `Generic dress intersects at ${row.heightCm} cm / ${row.weightKg} kg`).toBe(true);
      }
      const shortfallsAt = (height, weight) => results.find(
        row => row.heightCm === height && row.weightKg === weight,
      ).publishedDressSizes.map(size => size.shortfalls);
      expect(shortfallsAt(178, 55)).toEqual([[], [], []]);
      expect(shortfallsAt(160, 55)).toEqual([['chest'], [], []]);
      expect(shortfallsAt(178, 100)).toEqual([['chest', 'waist', 'hip'], ['chest', 'hip'], []]);
      expect(shortfallsAt(198, 150).every(size => size.length > 0)).toBe(true);
      const shortest = results[0].publishedDressSizes;
      expect(shortest.every(size => size.estimatedHemCm < 0)).toBe(true);
    }
  }, 180000);
});
