import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { calculateCameraFrame } from './cameraFraming';

function createBounds(width = 0.9, height = 1.75, depth = 0.4) {
  return new THREE.Box3(
    new THREE.Vector3(-width / 2, 0, -depth / 2),
    new THREE.Vector3(width / 2, height, depth / 2)
  );
}

function frame(options = {}) {
  return calculateCameraFrame({
    bounds: createBounds(),
    aspect: 1.2,
    ...options,
  });
}

describe('Camera framing', () => {
  it('positions the front camera correctly', () => {
    const result = frame({ preset: 'front' });

    expect(result.position.x).toBeCloseTo(0);
    expect(result.position.z).toBeGreaterThan(0);
    expect(result.target.y).toBeCloseTo(0.875);
  });

  it('positions the side camera correctly', () => {
    const result = frame({ preset: 'side' });

    expect(result.position.x).toBeGreaterThan(0);
    expect(result.position.z).toBeCloseTo(0);
  });

  it('positions the back camera correctly', () => {
    const result = frame({ preset: 'back' });

    expect(result.position.z).toBeLessThan(0);
    expect(result.position.x).toBeCloseTo(0);
  });

  it('keeps full-body cameras at target height', () => {
    for (const preset of ['front', 'side', 'back']) {
      const result = frame({ preset });

      expect(result.position.y)
        .toBeCloseTo(result.target.y);
    }
  });

  it('increases distance for taller avatars', () => {
    expect(frame({
      bounds: createBounds(0.9, 1.98),
    }).distance).toBeGreaterThan(frame({
      bounds: createBounds(0.9, 1.22),
    }).distance);
  });

  it('increases distance for narrow viewports', () => {
    expect(frame({
      aspect: 0.45,
    }).distance).toBeGreaterThan(frame({
      aspect: 1.8,
    }).distance);
  });

  it('accommodates wider comparison bounds', () => {
    expect(frame({
      bounds: createBounds(2.2),
    }).distance).toBeGreaterThan(frame().distance);
  });

  it('centers translated avatar bounds', () => {
    const bounds = createBounds();

    bounds.translate(new THREE.Vector3(2, 1, -3));

    const result = frame({ bounds });

    expect(result.target.x).toBeCloseTo(2);
    expect(result.target.y).toBeCloseTo(1.875);
    expect(result.target.z).toBeCloseTo(-3);
  });

  it('focuses detail mode on the upper torso', () => {
    const result = frame({ preset: 'detail' });

    expect(result.target.y).toBeGreaterThan(
      frame().target.y
    );
  });

  it('rejects empty bounds', () => {
    expect(() => frame({
      bounds: new THREE.Box3(),
    })).toThrow();
  });

  it('rejects invalid projection parameters', () => {
    expect(() => frame({ aspect: 0 })).toThrow();
    expect(() => frame({ fov: 180 })).toThrow();
    expect(() => frame({ padding: 0.5 })).toThrow();
  });

  it('rejects unknown camera presets', () => {
    expect(() => frame({
      preset: 'unknown',
    })).toThrow();
  });

  it('keeps all bounding-box corners inside full-body views', () => {
    for (const aspect of [0.45, 0.75, 1.2, 1.8]) {
      for (const preset of ['front', 'side', 'back']) {
        for (const width of [0.65, 1.2, 2.2]) {
          const bounds = createBounds(width);
          const result = frame({
            bounds,
            aspect,
            preset,
          });

          const camera = new THREE.PerspectiveCamera(
            34, aspect, 0.1, 40
          );

          camera.position.copy(result.position);
          camera.lookAt(result.target);
          camera.updateMatrixWorld(true);

          for (const x of [bounds.min.x, bounds.max.x]) {
            for (const y of [bounds.min.y, bounds.max.y]) {
              for (const z of [bounds.min.z, bounds.max.z]) {
                const projected = new THREE.Vector3(
                  x, y, z
                ).project(camera);

                expect(Math.abs(projected.x))
                  .toBeLessThan(1);

                expect(Math.abs(projected.y))
                  .toBeLessThan(1);

                expect(Math.abs(projected.z))
                  .toBeLessThan(1);
              }
            }
          }
        }
      }
    }
  });
});
