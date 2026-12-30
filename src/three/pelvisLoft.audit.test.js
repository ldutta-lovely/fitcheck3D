// @vitest-environment node

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolve } from 'node:path';

import {
  loadAuditGlb,
} from '../../scripts/lib/loadAuditGlb.js';

import {
  cloneGlbScene,
  applyMorphTargets,
  normalizeGlbAvatar,
} from './glbAvatar';

import {
  collectV3Avatar,
  validateV3Avatar,
} from './garmentBinding';

import { applyBodyVisibility } from './bodyVisibility';
import { computeBodyMetrics } from '../utils/bodyMath';
import { calibrateAvatar } from './bodyCalibration';
import {
  measureAvatarCircumferences,
} from './bodyCircumference';

import {
  buildIndependentTrouserLegs,
} from './independentTrousers';

import {
  buildBranchingGarment,
} from './branchingGarment';

import {
  measureLegRingSeparation,
  selectTrouserJunction,
} from './trouserJunction';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  buildPelvisLoft,
} from './pelvisLoft';

import {
  extractBodyProfile,
} from './bodyProfile';

const profiles = [
  { gender: 'female', heightCm: 155, weightKg: 80 },
  { gender: 'female', heightCm: 155, weightKg: 150 },
  { gender: 'male', heightCm: 175, weightKg: 80 },
  { gender: 'male', heightCm: 175, weightKg: 150 },
];

function dispose(root) {
  const geometries = new Set();
  const materials = new Set();

  root.traverse(mesh => {
    if (!mesh.isMesh) return;

    geometries.add(mesh.geometry);

    const list = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    list.forEach(material => {
      if (material) materials.add(material);
    });
  });

  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

describe('V8.3 anatomical pelvis loft', () => {
  for (const configuration of profiles) {
    const id = [
      configuration.gender,
      configuration.heightCm,
      configuration.weightKg,
    ].join('-');

    it(`constructs pelvis loft for ${id}`, async () => {
      const gltf = await loadAuditGlb(
        resolve(
          'public/models',
          `${configuration.gender}.glb`
        )
      );

      const root = cloneGlbScene(gltf);

      let garment;
      let branching;
      let pelvis;

      try {
        expect(validateV3Avatar(root)).toBeTruthy();

        const metrics = computeBodyMetrics({
          ...configuration,
          shape: 'athletic',
        });

        applyMorphTargets(root, metrics);

        const avatar = collectV3Avatar(root);

        applyBodyVisibility(avatar.body, true);

        const wrapper = normalizeGlbAvatar(
          root,
          metrics.heightCm
        );

        const calibration = calibrateAvatar(
          wrapper,
          avatar,
          metrics.measurementsCm
        );

        expect(calibration.status).toBe('converged');

        const before = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        const style = configuration.gender === 'female'
          ? 'palazzo'
          : 'trousers';

        garment = buildIndependentTrouserLegs(
          wrapper,
          { style }
        );

        expect(garment).not.toBeNull();
        expect(garment.children).toHaveLength(2);


        const left = garment.children.find(
          mesh => mesh.name === 'independent-leftLeg'
        );

        const right = garment.children.find(
          mesh => mesh.name === 'independent-rightLeg'
        );

        expect(left).toBeDefined();
        expect(right).toBeDefined();

        const separation = measureLegRingSeparation(
          left.geometry,
          right.geometry
        );

        const junction =
          selectTrouserJunction(separation);

        expect(junction.status).toBe('selected');
        expect(junction.junctionGap)
          .toBeGreaterThanOrEqual(0.005);

        const originalLeft = Array.from(
          left.geometry.attributes.position.array
        );

        const originalRight = Array.from(
          right.geometry.attributes.position.array
        );

        branching = buildBranchingGarment(
          left.geometry,
          right.geometry,
          junction
        );

        const topology =
          inspectGarmentTopology(branching);

        expect(isTrouserTopology(topology)).toBe(true);

        expect(topology.connectedComponents).toBe(1);
        expect(topology.boundaryLoops).toBe(3);
        expect(topology.eulerCharacteristic).toBe(-1);
        expect(topology.nonManifoldEdges).toBe(0);
        expect(topology.inconsistentWindingEdges).toBe(0);
        expect(topology.degenerateFaces).toBe(0);
        expect(topology.duplicateFaces).toBe(0);

        const position =
          branching.getAttribute('position');

        const normal =
          branching.getAttribute('normal');

        const uv =
          branching.getAttribute('uv');

        expect(normal.count).toBe(position.count);
        expect(uv.count).toBe(position.count);

        for (const attribute of [
          position, normal, uv
        ]) {
          expect(
            Array.from(attribute.array)
              .every(Number.isFinite)
          ).toBe(true);
        }

        const retainedVertices =
          junction.retainedRings * 65;

        let maximumDisplacement = 0;

        const originalPoint = new THREE.Vector3();
        const outputPoint = new THREE.Vector3();

        for (const [mesh, offset] of [
          [left, 0],
          [right, retainedVertices],
        ]) {
          const original =
            mesh.geometry.getAttribute('position');

          for (let i = 0; i < retainedVertices; i++) {
            originalPoint.fromBufferAttribute(
              original, i
            );

            outputPoint.fromBufferAttribute(
              position, offset + i
            );

            maximumDisplacement = Math.max(
              maximumDisplacement,
              originalPoint.distanceTo(outputPoint)
            );
          }
        }

        expect(maximumDisplacement).toBe(0);

        expect(
          Array.from(
            left.geometry.attributes.position.array
          )
        ).toEqual(originalLeft);

        expect(
          Array.from(
            right.geometry.attributes.position.array
          )
        ).toEqual(originalRight);

        const metadata =
          branching.userData.branchingGarment;

        expect(metadata.completeGarment).toBe(false);
        expect(metadata.upperBoundary).toHaveLength(128);

        const size = branching.boundingBox.getSize(
          new THREE.Vector3()
        );

        const report = {
          junction,
          topology,
          retainedVerticesPerLeg: retainedVertices,
          maximumDisplacement,
          upperBoundaryVertices:
            metadata.upperBoundary.length,
          vertices: position.count,
          triangles: branching.index.count / 3,
          widthCm: Number((size.x * 100).toFixed(3)),
          heightCm: Number((size.y * 100).toFixed(3)),
          depthCm: Number((size.z * 100).toFixed(3)),
          completeGarment: false,
        };


        const profile = extractBodyProfile(wrapper);

        expect(profile).not.toBeNull();

        const originalBranching = Array.from(
          branching.attributes.position.array
        );

        pelvis = buildPelvisLoft(
          branching,
          profile,
          { style }
        );

        const pelvisTopology =
          inspectGarmentTopology(pelvis);

        expect(
          isTrouserTopology(pelvisTopology)
        ).toBe(true);

        const pelvisPosition =
          pelvis.getAttribute('position');

        expect(
          pelvisPosition.count
        ).toBeGreaterThan(position.count);

        for (const name of [
          'position', 'normal', 'uv'
        ]) {
          const attribute =
            pelvis.getAttribute(name);

          expect(attribute.count)
            .toBe(pelvisPosition.count);

          expect(
            Array.from(attribute.array)
              .every(Number.isFinite)
          ).toBe(true);
        }

        expect(
          Array.from(
            pelvisPosition.array.slice(
              0, originalBranching.length
            )
          )
        ).toEqual(originalBranching);

        expect(
          Array.from(
            branching.attributes.position.array
          )
        ).toEqual(originalBranching);

        const loft =
          pelvis.userData.pelvisLoft;

        expect(loft.waistOpeningConstructed)
          .toBe(true);

        expect(loft.clearanceValidated)
          .toBe(false);

        expect(loft.completeGarment)
          .toBe(false);

        expect(loft.upperBoundary)
          .toHaveLength(128);

        const expectedWaist =
          profile.bounds.min.y +
          profile.height *
            (style === 'palazzo' ? 0.618 : 0.595);

        expect(loft.waistY)
          .toBeCloseTo(expectedWaist, 6);

        for (const id of loft.upperBoundary) {
          expect(pelvisPosition.getY(id))
            .toBeCloseTo(expectedWaist, 6);
        }

        report.pelvis = {
          vertices: pelvisPosition.count,
          triangles: pelvis.index.count / 3,
          topology: pelvisTopology,
          waistHeightCm: loft.waistY * 100,
          transitionHeightCm:
            (loft.transitionEndY - loft.startY) * 100,
          transitionRows: loft.transitionRows,
          loftRows: loft.loftRows,
          originalBranchingPreserved: true,
          clearanceValidated: false,
          completeGarment: false,
        };

        const after = measureAvatarCircumferences(
          wrapper,
          avatar.body
        );

        expect(after).toEqual(before);
        expect(avatar.garment.visible).toBe(true);

        console.log(`\n===== PELVIS LOFT AUDIT: ${id} =====`);

        console.log(JSON.stringify({
          id,
          style,
          measurementsPreserved: true,
          nativeGarmentPreserved: true,
          geometry: report,
          diagnostics: garment.userData.fitCheckGarment,
        }, null, 2));

      } finally {
        pelvis?.dispose();
        branching?.dispose();
        if (garment) dispose(garment);
        dispose(root);
      }
    }, 60000);
  }
});
