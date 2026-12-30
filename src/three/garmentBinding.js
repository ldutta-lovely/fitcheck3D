export const NATIVE_MORPH_NAMES = Object.freeze([
  'Weight_Heavy',
  'Skinny_Slim',
  'Muscle_Defined',
  'Bust_Expand',
  'Waist_Size',
  'Hips_Expand',
  'Belly_Expand',
]);

const BODY_V3 = /^FitCheck_(Female|Male)_V3_Body$/i;
const GARMENT_V3 = /^FitCheck_(Female|Male)_V3_Garment$/i;
const BODY_V2 = /^FitCheck_(Female|Male)_V2$/i;

export function isV3Body(mesh) {
  return Boolean(
    mesh?.isMesh && BODY_V3.test(mesh.name)
  );
}

export function isV3Garment(mesh) {
  return Boolean(
    mesh?.isMesh && GARMENT_V3.test(mesh.name)
  );
}

export function isNativeBody(mesh) {
  return Boolean(
    mesh?.isMesh &&
    (BODY_V2.test(mesh.name) || BODY_V3.test(mesh.name))
  );
}

export function isNativeMorphMesh(mesh) {
  return isNativeBody(mesh) || isV3Garment(mesh);
}

export function findNativeAttribute(geometry, name) {
  const target = name.toLowerCase();

  const key = Object.keys(geometry.attributes).find(
    (attribute) => attribute.toLowerCase() === target
  );

  return key ? geometry.getAttribute(key) : null;
}

export function collectV3Avatar(root) {
  const bodies = [];
  const garments = [];

  root.traverse((mesh) => {
    if (isV3Body(mesh)) bodies.push(mesh);
    if (isV3Garment(mesh)) garments.push(mesh);
  });

  if (!bodies.length && !garments.length) {
    return null;
  }

  if (bodies.length !== 1 || garments.length !== 1) {
    throw new Error(
      'V3 avatar must contain exactly one body and one garment'
    );
  }

  const body = bodies[0];
  const garment = garments[0];

  const bodyGender = body.name.match(BODY_V3)[1].toLowerCase();
  const garmentGender = garment.name.match(GARMENT_V3)[1].toLowerCase();

  if (bodyGender !== garmentGender) {
    throw new Error('V3 body and garment gender mismatch');
  }

  return {
    body,
    garment,
    gender: bodyGender,
  };
}

export function validateV3Avatar(root) {
  const avatar = collectV3Avatar(root);

  if (!avatar) return null;

  for (const mesh of [avatar.body, avatar.garment]) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const ids = findNativeAttribute(
      geometry,
      '_FITCHECK_ID'
    );

    if (!position || position.itemSize !== 3) {
      throw new Error(`Missing positions: ${mesh.name}`);
    }

    if (!ids || ids.itemSize !== 1 ||
        ids.count !== position.count) {
      throw new Error(`Invalid vertex IDs: ${mesh.name}`);
    }

    const expectedCount = isV3Body(mesh)
      ? 13380
      : avatar.gender === 'female' ? 2876 : 1696;

    const uniqueIds = new Set();

    for (let i = 0; i < ids.count; i++) {
      const id = ids.getX(i);

      if (!Number.isInteger(id) ||
          id < 0 || id >= expectedCount) {
        throw new Error(`Invalid source ID: ${mesh.name}`);
      }

      uniqueIds.add(id);
    }

    if (uniqueIds.size !== expectedCount) {
      throw new Error(`Incomplete source IDs: ${mesh.name}`);
    }

    const dictionary = mesh.morphTargetDictionary || {};
    const influences = mesh.morphTargetInfluences || [];
    const morphs = geometry.morphAttributes.position || [];

    if (Object.keys(dictionary).length !== 7 ||
        influences.length !== 7 ||
        morphs.length !== 7 ||
        !geometry.morphTargetsRelative) {
      throw new Error(`Invalid morph contract: ${mesh.name}`);
    }

    const targetIndices = new Set();

    for (const name of NATIVE_MORPH_NAMES) {
      const index = dictionary[name];

      if (!Number.isInteger(index) ||
          index < 0 || index >= morphs.length ||
          morphs[index].count !== position.count ||
          morphs[index].itemSize !== 3) {
        throw new Error(`Invalid morph ${name}: ${mesh.name}`);
      }

      targetIndices.add(index);
    }

    if (targetIndices.size !== 7) {
      throw new Error(`Duplicate morph indices: ${mesh.name}`);
    }
  }

  const visibility = findNativeAttribute(
    avatar.body.geometry,
    '_FITCHECK_VISIBLE'
  );

  const bodyIds = findNativeAttribute(
    avatar.body.geometry,
    '_FITCHECK_ID'
  );

  if (!visibility ||
      visibility.itemSize !== 1 ||
      visibility.count !== bodyIds.count) {
    throw new Error('Invalid V3 body visibility attribute');
  }

  const visibilityById = new Map();

  for (let i = 0; i < visibility.count; i++) {
    const value = visibility.getX(i);
    const id = bodyIds.getX(i);

    if (value !== 0 && value !== 1) {
      throw new Error('Invalid body visibility value');
    }

    if (visibilityById.has(id) &&
        visibilityById.get(id) !== value) {
      throw new Error('Inconsistent duplicated vertex visibility');
    }

    visibilityById.set(id, value);
  }

  const hiddenCount = [...visibilityById.values()]
    .filter((value) => value === 0).length;

  const expectedHidden = avatar.gender === 'female'
    ? 1622 : 2422;

  if (hiddenCount !== expectedHidden) {
    throw new Error('Unexpected hidden body vertex count');
  }

  return avatar;
}
