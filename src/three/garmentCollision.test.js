// @vitest-environment node

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
  inspectBodyGarmentCollision,
} from './garmentCollision';

describe('Body-garment collision analysis', () => {
  const scenarios = [
    {
      name: 'separated surfaces',
      offset: 2,
      collision: false,
    },
    {
      name: 'intersecting surfaces',
      offset: 0.4,
      collision: true,
    },
    {
      name: 'small positive clearance',
      offset: 1.01,
      collision: false,
    },
    {
      name: 'small surface penetration',
      offset: 0.99,
      collision: true,
    },
  ];

  for (const scenario of scenarios) {
    it(`detects ${scenario.name}`, () => {
      const body =
        new THREE.BoxGeometry(1, 1, 1);

      const garment =
        new THREE.BoxGeometry(1, 1, 1);

      garment.translate(
        scenario.offset, 0, 0
      );

      try {
        const result =
          inspectBodyGarmentCollision(
            body,
            garment
          );

        expect(result.intersectionFree)
          .toBe(!scenario.collision);

        if (scenario.collision) {
          expect(result.intersectionPairs)
            .toBeGreaterThan(0);

          expect(result.intersectingBodyTriangles)
            .toBeGreaterThan(0);

          expect(result.intersectingGarmentTriangles)
            .toBeGreaterThan(0);
        } else {
          expect(result.intersectionPairs)
            .toBe(0);
        }

        expect(
          Number.isFinite(result.minimumDistanceCm)
        ).toBe(true);

        expect(
          Number.isFinite(result.meanDistanceCm)
        ).toBe(true);

        expect(
          Number.isFinite(result.maximumDistanceCm)
        ).toBe(true);

        expect(result.sampledVertices)
          .toBe(garment.attributes.position.count);

        expect(result.signedClearanceValidated)
          .toBe(false);

        const regionalTotal = Object.values(
          result.regions
        ).reduce((sum, value) => sum + value, 0);

        expect(regionalTotal)
          .toBe(result.intersectionPairs);

      } finally {
        body.dispose();
        garment.dispose();
      }
    });
  }

  it('preserves original geometry', () => {
    const body =
      new THREE.BoxGeometry(1, 1, 1);

    const garment =
      new THREE.BoxGeometry(1, 1, 1);

    try {
      const bodyPositions =
        Array.from(body.attributes.position.array);

      const bodyIndices =
        Array.from(body.index.array);

      const garmentPositions =
        Array.from(garment.attributes.position.array);

      const garmentIndices =
        Array.from(garment.index.array);

      inspectBodyGarmentCollision(
        body,
        garment
      );

      expect(
        Array.from(body.attributes.position.array)
      ).toEqual(bodyPositions);

      expect(
        Array.from(body.index.array)
      ).toEqual(bodyIndices);

      expect(
        Array.from(garment.attributes.position.array)
      ).toEqual(garmentPositions);

      expect(
        Array.from(garment.index.array)
      ).toEqual(garmentIndices);

    } finally {
      body.dispose();
      garment.dispose();
    }
  });

  it('distinguishes containment from intersection', () => {
    const body =
      new THREE.BoxGeometry(1, 1, 1);

    const garment =
      new THREE.BoxGeometry(0.5, 0.5, 0.5);

    try {
      const result =
        inspectBodyGarmentCollision(
          body,
          garment
        );

      // Entirely contained surfaces need not
      // intersect. This is not proof of safe fit.
      expect(result.intersectionPairs).toBe(0);

      expect(result.signedClearanceValidated)
        .toBe(false);

    } finally {
      body.dispose();
      garment.dispose();
    }
  });
});
