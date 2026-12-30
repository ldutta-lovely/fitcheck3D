import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  buildBranchingGarment,
} from './branchingGarment';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

import {
  measureLegRingSeparation,
  selectTrouserJunction,
} from './trouserJunction';

function makeLeg(centerX, radius = 0.08) {
  const positions = [];

  for (let row = 0; row < 12; row++) {
    for (let col = 0; col <= 64; col++) {
      const angle = col / 64 * Math.PI * 2;

      positions.push(
        centerX + Math.cos(angle) * radius,
        row * 0.025,
        Math.sin(angle) * radius
      );
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      positions, 3
    )
  );

  return geometry;
}

describe('Branching garment construction', () => {
  it.each([
    [0.10, 0.08],
    [0.12, 0.09],
    [0.15, 0.10],
  ])(
    'connects separated legs at spacing %s',
    (spacing, radius) => {
      const left = makeLeg(-spacing, radius);
      const right = makeLeg(spacing, radius);

      let geometry;

      try {
        const separation =
          measureLegRingSeparation(left, right);

        const junction =
          selectTrouserJunction(separation);

        geometry = buildBranchingGarment(
          left, right, junction
        );

        const report =
          inspectGarmentTopology(geometry);

        expect(isTrouserTopology(report)).toBe(true);

        expect(report.connectedComponents).toBe(1);
        expect(report.boundaryLoops).toBe(3);
        expect(report.eulerCharacteristic).toBe(-1);

        expect(report.nonManifoldEdges).toBe(0);
        expect(report.duplicateFaces).toBe(0);
        expect(report.degenerateFaces).toBe(0);
        expect(report.inconsistentWindingEdges).toBe(0);

        for (const name of [
          'position', 'normal', 'uv'
        ]) {
          const attribute =
            geometry.getAttribute(name);

          expect(
            Array.from(attribute.array)
              .every(Number.isFinite)
          ).toBe(true);
        }

        expect(
          geometry.userData.branchingGarment
            .completeGarment
        ).toBe(false);

        console.log(JSON.stringify(report, null, 2));

      } finally {
        geometry?.dispose();
        left.dispose();
        right.dispose();
      }
    }
  );

  it('preserves original leg coordinates', () => {
    const left = makeLeg(-0.12);
    const right = makeLeg(0.12);

    const beforeLeft = Array.from(
      left.attributes.position.array
    );

    const beforeRight = Array.from(
      right.attributes.position.array
    );

    let geometry;

    try {
      const junction = selectTrouserJunction(
        measureLegRingSeparation(left, right)
      );

      geometry = buildBranchingGarment(
        left, right, junction
      );

      expect(
        Array.from(left.attributes.position.array)
      ).toEqual(beforeLeft);

      expect(
        Array.from(right.attributes.position.array)
      ).toEqual(beforeRight);

    } finally {
      geometry?.dispose();
      left.dispose();
      right.dispose();
    }
  });

  it('rejects an unavailable junction', () => {
    expect(() => buildBranchingGarment(
      null,
      null,
      { status: 'unavailable' }
    )).toThrow('Invalid branching options');
  });

  it('rejects overlapping retained rings', () => {
    const left = makeLeg(-0.03);
    const right = makeLeg(0.03);

    try {
      expect(() => buildBranchingGarment(
        left,
        right,
        {
          status: 'selected',
          retainedRings: 12,
        }
      )).toThrow('Invalid retained leg geometry');

    } finally {
      left.dispose();
      right.dispose();
    }
  });
});
