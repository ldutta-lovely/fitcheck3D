
import {
  retainLargestComponent,
} from './garmentComponents';

import * as THREE from 'three';

import {
  smoothSurfaceNormals,
} from './surfaceNormals';

import {
  inspectGarmentTopology,
  isTrouserTopology,
} from './garmentTopology';

const STYLES = {
  trousers: {
    hem: 0.065,
    waist: 0.595,
    clearance: 0.018,
  },
  palazzo: {
    hem: 0.065,
    waist: 0.618,
    clearance: 0.025,
  },
  joggers: {
    hem: 0.075,
    waist: 0.595,
    clearance: 0.018,
  },
};

function clipAtHeight(
  polygon,
  height,
  keepAbove
) {
  const output = [];

  const distance = (point) =>
    keepAbove
      ? point.y - height
      : height - point.y;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];

    const b =
      polygon[(i + 1) % polygon.length];

    const da = distance(a);
    const db = distance(b);

    const insideA = da >= 0;
    const insideB = db >= 0;

    if (insideA) {
      output.push(a.clone());
    }

    if (insideA !== insideB) {
      const t = da / (da - db);

      const point = a.clone().lerp(b, t);

      point.y = height;

      output.push(point);
    }
  }

  return output;
}

export function buildAnatomicalTrousers(
  bodyGeometry,
  {
    style = 'trousers',
    clearance = STYLES[style]?.clearance,
    crotchScale = 1,
    pelvisScale = 1,

  } = {}
) {
  const options = STYLES[style];

  if (!options) {
    throw new Error('Unsupported trouser style');
  }

  if (
    !Number.isFinite(clearance) ||
    clearance <= 0 ||
    clearance > 0.05
  ) {
    throw new Error('Invalid fabric clearance');
  }

  for (const scale of [crotchScale, pelvisScale]) {
    if (
      !Number.isFinite(scale) ||
      scale < 0.2 ||
      scale > 2
    ) {
      throw new Error('Invalid regional clearance scale');
    }
  }

  const source = bodyGeometry.clone();

  try {
    smoothSurfaceNormals(source);

    source.computeBoundingBox();

    const bounds = source.boundingBox;

    const height =
      bounds.max.y - bounds.min.y;

    const hemY =
      bounds.min.y + height * options.hem;

    const waistY =
      bounds.min.y + height * options.waist;

    const position =
      source.getAttribute('position');

    const normal =
      source.getAttribute('normal');

    const index = source.index;

    if (!index || !normal || height <= 0) {
      throw new Error('Invalid body geometry');
    }

    const expanded = [];

    for (let i = 0; i < position.count; i++) {
      const point = new THREE.Vector3()
        .fromBufferAttribute(position, i);

      const direction = new THREE.Vector3()
        .fromBufferAttribute(normal, i)
        .normalize();

      const normalizedY =
        (point.y - bounds.min.y) / height;

      const crotchWeight =
        THREE.MathUtils.smoothstep(
          normalizedY, 0.30, 0.38
        ) * (
          1 - THREE.MathUtils.smoothstep(
            normalizedY, 0.46, 0.52
          )
        );

      const pelvisWeight =
        THREE.MathUtils.smoothstep(
          normalizedY, 0.46, 0.52
        ) * (
          1 - THREE.MathUtils.smoothstep(
            normalizedY, 0.56, 0.63
          )
        );

      const regionalScale =
        1 +
        (crotchScale - 1) * crotchWeight +
        (pelvisScale - 1) * pelvisWeight;

      point.addScaledVector(
        direction,
        clearance * regionalScale
      );

      expanded.push(point);
    }

    const vertices = [];
    const indices = [];
    const uv = [];
    const welded = new Map();

    const tolerance = 0.000001;

    function addVertex(point) {
      const key = [
        point.x,
        point.y,
        point.z,
      ].map(value =>
        Math.round(value / tolerance)
      ).join(':');

      if (welded.has(key)) {
        return welded.get(key);
      }

      const id = vertices.length / 3;

      vertices.push(
        point.x,
        point.y,
        point.z
      );

      uv.push(
        (point.x - bounds.min.x) /
          Math.max(
            bounds.max.x - bounds.min.x,
            tolerance
          ),
        (point.y - hemY) /
          (waistY - hemY)
      );

      welded.set(key, id);

      return id;
    }

    const faces = new Set();

    for (let i = 0; i < index.count; i += 3) {
      let polygon = [
        expanded[index.getX(i)],
        expanded[index.getX(i + 1)],
        expanded[index.getX(i + 2)],
      ];

      polygon = clipAtHeight(
        polygon,
        hemY,
        true
      );

      polygon = clipAtHeight(
        polygon,
        waistY,
        false
      );

      if (polygon.length < 3) {
        continue;
      }

      for (
        let j = 1;
        j < polygon.length - 1;
        j++
      ) {
        const a = polygon[0];
        const b = polygon[j];
        const c = polygon[j + 1];

        const area = b.clone()
          .sub(a)
          .cross(c.clone().sub(a))
          .lengthSq();

        if (area < 1e-16) {
          continue;
        }

        const face = [
          addVertex(a),
          addVertex(b),
          addVertex(c),
        ];

        if (new Set(face).size !== 3) {
          continue;
        }

        const key = [...face]
          .sort((x, y) => x - y)
          .join(':');

        if (faces.has(key)) {
          continue;
        }

        faces.add(key);
        indices.push(...face);
      }
    }

    const geometry =
      new THREE.BufferGeometry();

    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        vertices, 3
      )
    );

    geometry.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(
        uv, 2
      )
    );

    geometry.setIndex(indices);

    smoothSurfaceNormals(geometry);

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const filtered =
      retainLargestComponent(geometry);

    geometry.dispose();

    const topology =
      inspectGarmentTopology(filtered);

    filtered.userData.anatomicalTrousers = {
      style,
      clearance,
      crotchScale,
      pelvisScale,
      hemY,
      waistY,
      topology,
      componentFilter:
        filtered.userData.componentFilter,
      validTrouserTopology:
        isTrouserTopology(topology),
      clearanceValidated: false,
      completeGarment: false,
    };

    return filtered;

  } finally {
    source.dispose();
  }
}
