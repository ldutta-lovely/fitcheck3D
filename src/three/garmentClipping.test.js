import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { clipSurfaceTriangle } from './garmentClipping.js';

const vertex = (x, y) => ({
  position: new Vector3(x, y, 0),
  normal: new Vector3(0, 0, 1),
});

const triangle = [
  vertex(-1, 0),
  vertex(1, 0),
  vertex(0, 1),
];

it('cuts the finished surface exactly at the hem plane', () => {
  const result = clipSurfaceTriangle(
    triangle,
    [p => p.y - 0.25]
  );

  expect(result).toHaveLength(3);

  expect(result.every(
    ({ position }) => position.y >= 0.25
  )).toBe(true);

  expect(result.filter(
    ({ position }) => position.y === 0.25
  )).toHaveLength(2);
});

it('removes the neckline notch without losing surrounding cloth', () => {
  const result = clipSurfaceTriangle(
    triangle,
    [],
    [p => p.x, p => p.y - 0.5]
  );

  let area = 0;

  for (let i = 0; i < result.length; i += 3) {
    const [a, b, c] = result
      .slice(i, i + 3)
      .map(({ position }) => position);

    area += b.clone().sub(a)
      .cross(c.clone().sub(a))
      .length() / 2;
  }

  expect(area).toBeCloseTo(0.875);
});

it('returns no cloth when the cut excludes the triangle', () => {
  expect(
    clipSurfaceTriangle(triangle, [p => p.y - 2])
  ).toEqual([]);
});
