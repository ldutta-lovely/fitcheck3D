import * as THREE from 'three';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

export function retainLargestComponent(geometry) {
  const position =
    geometry.getAttribute('position');

  const index = geometry.index;

  if (!position || !index || index.count === 0) {
    throw new Error('Indexed geometry required');
  }

  const adjacency = Array.from(
    { length: position.count },
    () => []
  );

  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);

    adjacency[a].push(b, c);
    adjacency[b].push(a, c);
    adjacency[c].push(a, b);
  }

  const labels = new Int32Array(
    position.count
  ).fill(-1);

  const components = [];

  for (
    let start = 0;
    start < position.count;
    start++
  ) {
    if (
      labels[start] !== -1 ||
      adjacency[start].length === 0
    ) {
      continue;
    }

    const id = components.length;

    const stack = [start];
    const vertices = [];

    labels[start] = id;

    while (stack.length) {
      const current = stack.pop();

      vertices.push(current);

      for (const next of adjacency[current]) {
        if (labels[next] !== -1) {
          continue;
        }

        labels[next] = id;
        stack.push(next);
      }
    }

    components.push({
      id,
      vertices,
      triangles: 0,
      surfaceArea: 0,
      bounds: new THREE.Box3(),
    });
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  const triangle = new THREE.Triangle();

  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i);
    const ib = index.getX(i + 1);
    const ic = index.getX(i + 2);

    const component = components[labels[ia]];

    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);

    triangle.set(a, b, c);

    component.triangles++;

    component.surfaceArea +=
      triangle.getArea();

    component.bounds.expandByPoint(a);
    component.bounds.expandByPoint(b);
    component.bounds.expandByPoint(c);
  }

  const selected = [...components].sort(
    (x, y) => y.surfaceArea - x.surfaceArea
  )[0];

  if (!selected) {
    throw new Error('No connected surface found');
  }

  const mapping = new Map();

  const output = new THREE.BufferGeometry();

  for (
    let i = 0;
    i < selected.vertices.length;
    i++
  ) {
    mapping.set(selected.vertices[i], i);
  }

  for (const [name, attribute] of Object.entries(
    geometry.attributes
  )) {
    const values = new attribute.array.constructor(
      selected.vertices.length *
      attribute.itemSize
    );

    for (
      let i = 0;
      i < selected.vertices.length;
      i++
    ) {
      const original = selected.vertices[i];

      for (
        let j = 0;
        j < attribute.itemSize;
        j++
      ) {
        values[i * attribute.itemSize + j] =
          attribute.array[
            original * attribute.itemSize + j
          ];
      }
    }

    output.setAttribute(
      name,
      new THREE.BufferAttribute(
        values,
        attribute.itemSize,
        attribute.normalized
      )
    );
  }

  const indices = [];

  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i);

    if (labels[ia] !== selected.id) {
      continue;
    }

    indices.push(
      mapping.get(ia),
      mapping.get(index.getX(i + 1)),
      mapping.get(index.getX(i + 2))
    );
  }

  output.setIndex(indices);

  smoothSurfaceNormals(output);

  output.computeBoundingBox();
  output.computeBoundingSphere();

  output.userData.componentFilter = {
    originalComponents: components.length,
    retainedComponents: 1,
    removedComponents: components.length - 1,
    selectedComponent: selected.id,
    components: components.map(component => ({
      id: component.id,
      vertices: component.vertices.length,
      triangles: component.triangles,
      surfaceArea: component.surfaceArea,
      bounds: {
        min: component.bounds.min.toArray(),
        max: component.bounds.max.toArray(),
      },
    })),
  };

  return output;
}
