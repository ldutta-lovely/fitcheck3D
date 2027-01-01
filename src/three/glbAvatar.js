import { createStudioSkinMaterial } from './skinMaterial.js';
import { buildDrapedPanel, clearDrapedPanel } from './drapedPanel';
import { createShellOffsetLimiter, createWaistLayerClearance, selectLowerBodyTriangles } from './shellClearance';
import {
  clipSurfaceTriangle,
  readSurfaceVertex,
} from './garmentClipping';
import { applyNativeBodyVolume } from './bodyDeformation';
import {
  isNativeMorphMesh,
  isV3Garment,
  validateV3Avatar,
  collectV3Avatar,
} from './garmentBinding';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createFabricBumpTexture, createFabricTexture } from '../utils/textures';
import { FIT_OPTIONS } from '../types/schema';

const HEAD_PART_PATTERN =
  /^FitCheck_(Hair|Eyebrows|Eye_L|Eye_R)(?:[._-][0-9]+)?$/i;

export function getFitCheckHeadPart(object) {
  let current = object;

  while (current) {
    const match = HEAD_PART_PATTERN.exec(current.name || '');

    if (match) return match[1].toLowerCase();

    current = current.parent;
  }

  return null;
}

const loader = new GLTFLoader();
const defaultUrlCache = new Map(); // url -> successfully loaded glTF

async function readModelResponse(response, onProgress) {
  if (!onProgress || !response.body?.getReader) return response.arrayBuffer();

  const reader = response.body.getReader();
  const size = response.headers.get('X-File-Size') ?? (
    response.headers.get('Content-Encoding') ? null : response.headers.get('Content-Length')
  );
  const total = Number(size);
  const chunks = [];
  let loaded = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      onProgress({ loaded, total });
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

/** Loads a default avatar and caches successfully parsed models for this session. */
export async function loadDefaultGlbAvatar(gender = 'female', onProgress, signal) {
  const url = `/models/${gender === 'male' ? 'male' : 'female'}.glb`;
  signal?.throwIfAborted();
  if (defaultUrlCache.has(url)) return defaultUrlCache.get(url);

  const response = await fetch(url, { cache: 'no-cache', signal });
  const contentType = response.headers.get('Content-Type') || '';
  if (!response.ok || contentType.toLowerCase().startsWith('text/html')) {
    await response.body?.cancel();
    return null;
  }

  const bytes = await readModelResponse(response, onProgress);
  signal?.throwIfAborted();
  const gltf = await loader.parseAsync(bytes, '/models/');
  signal?.throwIfAborted();
  defaultUrlCache.set(url, gltf);
  return gltf;
}

/**
 * Loads a user-selected local `.glb` / `.gltf` File or object URL in the browser.
 */
export async function loadLocalGlbFile(file) {
  const buffer = await file.arrayBuffer();
  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (gltf) => resolve(gltf),
      (err) => reject(err || new Error('Could not parse GLB file.'))
    );
  });
}

/**
 * Maps FitCheck 3D body metrics onto common MPFB2 / MakeHuman / Blender / ReadyPlayerMe / SMPL
 * morph-target (shape key) names. Returns the list of matched morph target names.
 */
export function applyMorphTargets(root, metrics) {
  const v3Avatar = validateV3Avatar(root);
  const matched = new Set();
  const softF = metrics.softFactor ?? Math.max(0, Math.min(1, (metrics.bmi - 22.5) / 10.5));
  const skinnyF = metrics.skinnyFactor ?? Math.max(0, Math.min(1, (21.5 - metrics.bmi) / 5.0));
  const mDef = metrics.muscleDef ?? 0.5;
  const sf = metrics.shapeFactors || {};
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  const targetValue = (rawName) => {
    const n = rawName.toLowerCase();
    // Weight / softness / heaviness
    if (/(weight|heavy|fat|soft|plus|overweight|chubby|fullbody)/.test(n)) {
      return clamp01(softF);
    }
    // Skinny / slender / thin
    if (/(skinny|thin|slim|emaciated|leanframe)/.test(n)) {
      return clamp01(skinnyF);
    }
    // Muscle / athletic definition
    if (/(muscle|muscular|athletic|fit|toned|buff|bodybuilder)/.test(n)) {
      return clamp01(mDef);
    }
    // Waist / belly / stomach
    if (/(belly|stomach|tummy|gut|abdomen|waist.*large|waist.*size)/.test(n)) {
      return clamp01(softF * 0.85 + (metrics.shape === 'apple' ? 0.25 : 0));
    }
    // Bust / breast / chest
    if (/(breast|bust|chest)/.test(n)) {
      const bias = ((sf.chest ?? 1) - 0.9) / 0.35;
      return clamp01(bias * 0.65 + softF * 0.35);
    }
    // Hips / glutes
    if (/(hip|hips|pelvis|glute|butt)/.test(n)) {
      const bias = ((sf.hip ?? 1) - 0.9) / 0.35;
      return clamp01(bias * 0.65 + softF * 0.3);
    }
    // Shoulders
    if (/(shoulder)/.test(n)) {
      const bias = ((sf.shoulder ?? 1) - 0.9) / 0.3;
      return clamp01(bias * 0.7 + mDef * 0.25);
    }
    return null;
  };

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.morphTargetDictionary || !obj.morphTargetInfluences) return;
    for (const [name, idx] of Object.entries(obj.morphTargetDictionary)) {
      const nativeAvatar =
        isNativeMorphMesh(obj) ||
        Boolean(v3Avatar && getFitCheckHeadPart(obj));

      const bmi = metrics.bmi;
      const radii = metrics.radiiScale || {};

      const nativeWeight = clamp01(
        (bmi - 21.5) / 23.5
      );

      const nativeSlim = clamp01(
        (21.5 - bmi) / 9.5
      );

      const regionalInfluence = (scale, range) =>
        clamp01(((scale ?? 1) - 1) / range);

      const nativeValues = {
        Weight_Heavy: nativeWeight,
        Skinny_Slim: nativeSlim,

        Muscle_Defined: clamp01(
          mDef * 0.65 * (1 - nativeWeight * 0.75)
        ),

        Bust_Expand: regionalInfluence(
          radii.chest, 0.55
        ),

        Waist_Size: regionalInfluence(
          radii.waist, 0.60
        ),

        Hips_Expand: regionalInfluence(
          radii.hip, 0.55
        ),

        Belly_Expand: clamp01(
          nativeWeight * 0.65 +
          regionalInfluence(radii.waist, 0.60) * 0.35 +
          (metrics.shape === 'apple' ? 0.15 : 0)
        ),
      };

      const val =
        nativeAvatar &&
        Object.hasOwn(nativeValues, name)
          ? nativeValues[name]
          : targetValue(name);

      if (val !== null) {
        obj.morphTargetInfluences[idx] = val;
        matched.add(name);
      }
    }
  });

  if (v3Avatar) {
    const { body, garment } = v3Avatar;

    for (const [name, index] of Object.entries(
      body.morphTargetDictionary
    )) {
      const garmentIndex = garment.morphTargetDictionary[name];

      if (
        body.morphTargetInfluences[index] !==
        garment.morphTargetInfluences[garmentIndex]
      ) {
        throw new Error(`Unsynchronized morph: ${name}`);
      }
    }
  }

  if (v3Avatar) {
    const { body } = v3Avatar;

    root.traverse((obj) => {
      if (!obj.isMesh || !getFitCheckHeadPart(obj)) return;
      if (!obj.morphTargetDictionary || !obj.morphTargetInfluences) return;

      for (const name of [
        'Weight_Heavy',
        'Skinny_Slim',
        'Muscle_Defined',
      ]) {
        const bodyIndex = body.morphTargetDictionary[name];
        const headIndex = obj.morphTargetDictionary[name];

        if (bodyIndex === undefined || headIndex === undefined) continue;

        obj.morphTargetInfluences[headIndex] =
          body.morphTargetInfluences[bodyIndex];
      }
    });
  }

  if (v3Avatar) {
    const { body } = v3Avatar;

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (!obj.userData.fitCheckIndependentGarment) return;

      for (const [name, bodyIndex] of Object.entries(
        body.morphTargetDictionary
      )) {
        const garmentIndex =
          obj.morphTargetDictionary?.[name];

        if (garmentIndex === undefined) {
          throw new Error(
            `Independent garment missing morph: ${name}`
          );
        }

        obj.morphTargetInfluences[garmentIndex] =
          body.morphTargetInfluences[bodyIndex];
      }
    });
  }

  applyNativeBodyVolume(root, metrics);

  return Array.from(matched);
}

/**
 * Scales & grounds a cloned GLB avatar so its feet rest cleanly at y = 0, centered at x/z = 0,
 * matching the user's exact height in meters.
 */
export function normalizeGlbAvatar(root, heightCm = 165) {
  root.updateMatrixWorld(true);
  const v3Avatar = collectV3Avatar(root);

  const box = new THREE.Box3().setFromObject(
    v3Avatar ? v3Avatar.body : root,
    true
  );
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = Math.max(0.01, size.y);
  const targetHeight = Math.max(1.2, Math.min(2.05, heightCm / 100));
  const scale = targetHeight / rawHeight;

  const wrapper = new THREE.Group();
  wrapper.name = 'glb-avatar-wrapper';
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

/**
 * Tints likely skin materials on a loaded GLB without overriding eyes, teeth, hair, or lashes.
 */
export function applySkinToneToGlb(root, skinTone, isGhost = false) {
  const skipRe = /(eye|iris|cornea|pupil|teeth|tooth|tongue|lash|brow|hair|nail|cloth|shirt|pant|shoe)/i;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = !isGhost;
    obj.receiveShadow = !isGhost;

    if (isGhost) {
      obj.material = new THREE.MeshStandardMaterial({
        color: '#88929b',
        roughness: 0.65,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      return;
    }

    if (isV3Garment(obj) || getFitCheckHeadPart(obj)) {
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((material) => material.clone())
        : obj.material.clone();

      return;
    }

    const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = origMats.map((m) => {
      if (!m || !m.clone) return m;
      const label = `${obj.name || ''} ${m.name || ''}`;
      if (!skipRe.test(label) && !m.map) {
        return createStudioSkinMaterial(skinTone);
      }
      return m.clone();
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });
}

function computeDeformedPosition(mesh, index, outVec) {
  const posAttr = mesh.geometry.attributes.position;
  outVec.fromBufferAttribute(posAttr, index);

  // Bake active morph targets directly so garment shell hugs the exact morphed body
  const morphPos = mesh.geometry.morphAttributes?.position;
  const influences = mesh.morphTargetInfluences;
  if (morphPos && influences) {
    const tmp = new THREE.Vector3();
    for (let m = 0; m < morphPos.length; m++) {
      const w = influences[m] || 0;
      if (Math.abs(w) < 0.0001) continue;
      tmp.fromBufferAttribute(morphPos[m], index);
      // Three.js stores relative deltas unless morphTargetsRelative is false
      if (mesh.geometry.morphTargetsRelative) {
        outVec.addScaledVector(tmp, w);
      } else {
        outVec.lerp(tmp, w);
      }
    }
  }
  return outVec;
}

/**
 * Calculates a vertex normal using active morph influences.
 * Supports both baked native avatars and custom GLB models.
 */
function computeDeformedNormal(mesh, index, outVec) {
  const geometry = mesh.geometry;
  const normalAttr = geometry.getAttribute('normal');

  if (!normalAttr) {
    return outVec.set(0, 1, 0);
  }

  outVec.fromBufferAttribute(normalAttr, index);

  const base = outVec.clone();
  const morphNormals = geometry.morphAttributes?.normal;
  const influences = mesh.morphTargetInfluences;

  if (morphNormals && influences) {
    const delta = new THREE.Vector3();

    for (let m = 0; m < morphNormals.length; m++) {
      const weight = influences[m] || 0;

      if (Math.abs(weight) < 0.000001) continue;

      delta.fromBufferAttribute(morphNormals[m], index);

      if (!geometry.morphTargetsRelative) {
        delta.sub(base);
      }

      outVec.addScaledVector(delta, weight);
    }
  }

  return outVec.normalize();
}

function getSlotBounds(item, heightM) {
  const style = item.style || 'tshirt';
  if (item.slot === 'dress') {
    const tHem = style === 'anarkali' ? 0.115 : style === 'mini_dress' || style === 'tube_dress' ? 0.37 : 0.245;
    const tTop = style === 'tube_dress' ? 0.768 : 0.828;
    const maxArmX = style === 'tube_dress' ? 0.19 : style === 'anarkali' ? 0.38 : 0.25;
    return { yMin: tHem * heightM, yMax: tTop * heightM, maxArmX, isBottom: false, neckCutY: tTop * heightM };
  }
  if (item.slot === 'bottom') {
    const yMin = (style === 'shorts' ? 0.325 : style === 'skirt' ? 0.215 : style === 'joggers' ? 0.068 : 0.056) * heightM;
    const yMax = (style === 'skirt' || style === 'palazzo' ? 0.618 : 0.595) * heightM;
    // Exclude outstretched arms & hands from bottoms!
    return { yMin, yMax, maxArmX: 0.225, isBottom: true, neckCutY: yMax };
  }
  // Tops
  const yMin =
    (style === 'kurta' ? 0.365 : style === 'croptop' ? 0.652 : style === 'oversized_tee' ? 0.538 : style === 'blazer' ? 0.528 : 0.558) *
    heightM;
  const yMax = 0.832 * heightM;
  const maxArmX =
    style === 'croptop'
      ? 0.23
      : style === 'tshirt'
      ? 0.275
      : style === 'oversized_tee'
      ? 0.305
      : 0.375; // stops cleanly at wrist so sculpted hands & fingers stay bare!
  return { yMin, yMax, maxArmX, isBottom: false, neckCutY: yMax };
}

/**
 * Extracts a clean, tailored garment shell directly from the loaded GLB body's morphed triangles,
 * clipping triangles against garment boundaries and
 * excluding arms/hands from bottoms. Uses clean cylindrical/planar UVs so prints never mirror.
 */
function getShellBaseOffset(style, fitEase) {
  const styleEase = {
    oversized_tee: 0.014,
    hoodie: 0.013,
    blazer: 0.013,
    kurta: 0.012,
    palazzo: 0.010,
  };

  return Math.max(
    0.012,
    fitEase * 0.65 +
    (styleEase[style] ?? 0.004) +
    0.009
  );
}

function getHemFlare(style, y, height, scale) {
  if (style === 'palazzo' && y < 0.45 * height) {
    return ((0.45 * height - y) /
      (0.40 * height)) * 0.032 * scale;
  }

  if (style === 'kurta' && y < 0.50 * height) {
    return ((0.50 * height - y) /
      (0.14 * height)) * 0.024 * scale;
  }

  if (style === 'trousers' && y < 0.42 * height) {
    return ((0.42 * height - y) /
      (0.37 * height)) * 0.012 * scale;
  }

  return 0;
}

function getNecklineCutout(item, yMax, height) {
  if (item.slot === 'bottom' ||
      item.style === 'tube_dress') {
    return [];
  }

  const vNeck =
    item.style === 'shirt' ||
    item.style === 'blazer';

  const depth = height * (vNeck ? 0.052 : 0.032);
  const halfWidth = height * (vNeck ? 0.047 : 0.045);
  const frontDepth = height * 0.040;

  const center = p =>
    p.y - yMax + depth + 0.48 * (p.z - frontDepth);

  const profile = vNeck
    ? [-1, 1].map(side => p => center(p) - side * depth * p.x / halfWidth)
    // Tangents approximate a rounded crew neckline with linear clipping planes.
    : [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map(fraction =>
        p => center(p) + depth * fraction * (fraction - 2 * p.x / halfWidth));
  return [...profile, p => halfWidth - p.x, p => halfWidth + p.x];
}

function getSleeveCut(item, metrics, height) {
  const style = item.style || 'tshirt';
  const [x, y] = {
    croptop: [0.150, 0.746],
    tshirt: [0.168, 0.725],
    oversized_tee: [0.189, 0.703],
    midi_dress: [0.155, 0.741],
    mini_dress: [0.155, 0.741],
    tube_dress: [0.130, 0.776],
    anarkali: [0.214, 0.671],
    kurta: [0.225, 0.658],
  }[style] ?? [0.237, 0.649];
  const shift = metrics.gender === 'male' ? 0.012 : 0;
  const torsoWidth = height * (style === 'tube_dress' ? 0.128 : 0.147)
    * (1 + Math.max(0, (metrics.radiiScale?.chest ?? 1) - 1) * 0.35);
  // The arms slope down in the native pose. Cut across the arm's axis rather than straight down.
  return p => Math.max(torsoWidth, (x + shift) * height + 0.72 * (p.y - y * height));
}

export function buildShellGarmentFromModel(
  wrapper,
  item,
  metrics,
  fitPref = 'regular',
  { bottomItem = null, bottomShell = null } = {},
) {
  const fitEase = FIT_OPTIONS.find(
    fit => fit.id === fitPref
  )?.ease ?? 0.018;

  const style = item.style || 'tshirt';
  const baseOffset = getShellBaseOffset(style, fitEase);

  const heightM = metrics.heightCm / 100;
  const sk = metrics.skeletalScale;
  const softness = metrics.softFactor ?? 0;

  const { yMin, yMax, maxArmX, isBottom } =
    getSlotBounds(item, heightM);

  const maxAbsX =
    maxArmX * sk * (1 + softness * 0.22);

  const bottomLimit =
    0.245 * sk * (1 + softness * 0.24);

  const neckCutout =
    getNecklineCutout(item, yMax, heightM);
  const nativeBody = collectV3Avatar(wrapper)?.body;
  const sleeveCut = nativeBody && !isBottom
    ? getSleeveCut(item, metrics, heightM)
    : null;

  const underlayer =
    item.slot === 'top' && bottomItem?.slot === 'bottom'
      ? getSlotBounds(bottomItem, heightM)
      : null;

  const bottomStyle = bottomItem?.style || 'tshirt';

  const bottomOffset =
    getShellBaseOffset(bottomStyle, fitEase);
  const bottomPanel = bottomShell?.getObjectByName('garment-panel');

  // Clean UVs: repeat=1 for graphic (centered chest print) & custom images, tiled for weaves/prints
  const pattern = item.pattern || 'cotton';
  const isSinglePrint = pattern === 'graphic' || Boolean(item.customImage);
  const repX = isSinglePrint ? 1 : 3.2;
  const repY = isSinglePrint ? 1 : 2.6;

  const mat = new THREE.MeshPhysicalMaterial({
    map: createFabricTexture({
      color: item.color || '#4b6e8c',
      pattern,
      customImage: item.customImage || null,
      repeatX: repX,
      repeatY: repY,
    }),
    bumpMap: createFabricBumpTexture(pattern, repX, repY),
    bumpScale: pattern === 'denim' ? 0.006 : pattern === 'linen' ? 0.004 : 0.0025,
    roughness: pattern === 'denim' ? 0.9 : pattern === 'linen' ? 0.88 : 0.83,
    metalness: 0.0,
    sheen: style === 'blazer' ? 0.25 : 0.38,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color(item.color || '#4b6e8c').lerp(new THREE.Color('#ffffff'), 0.3),
    side: THREE.DoubleSide,
  });

  const skipRe = /(eye|iris|cornea|pupil|teeth|tooth|tongue|lash|brow|hair|nail)/i;
  const group = new THREE.Group();
  group.name = `shell-garment-${item.slot}`;

  const flare = {
    skirt: 0.057,
    midi_dress: 0.070,
    mini_dress: 0.038,
    tube_dress: 0.025,
    anarkali: 0.128,
    kurta: 0.025,
  }[style];
  const waistY = isBottom ? yMax : (style === 'kurta' ? 0.634 : 0.601) * heightM;
  const panel = nativeBody && (flare !== undefined || item.slot === 'dress')
    ? buildDrapedPanel(wrapper, nativeBody, {
        hemY: yMin,
        waistY,
        flare: (flare ?? 0.055) * heightM,
        clearanceAt: y => {
          const allowance = baseOffset + 0.006;
          if (!underlayer || y < underlayer.yMin) return allowance;
          const underlayerClearance = bottomOffset + getHemFlare(bottomStyle, y, heightM, sk) + 0.014;
          const overlap = 1 - THREE.MathUtils.smoothstep(y, underlayer.yMax, underlayer.yMax + 0.024);
          return allowance + Math.max(0, underlayerClearance - allowance) * overlap;
        },
        material: mat,
        underlayer: bottomShell,
      })
    : null;
  const torsoSpan = Math.max(0.1, yMax - yMin);
  if (panel) {
    // Continue the bodice's print onto the panel.
    if (!isBottom) {
      const positions = panel.geometry.getAttribute('position');
      const uvs = panel.geometry.getAttribute('uv');
      const printWidth = (isSinglePrint ? 0.36 : 0.42) * sk;
      for (let i = 0; i < positions.count; i++) {
        uvs.setXY(i, 0.5 + positions.getX(i) / printWidth, (positions.getY(i) - yMin) / torsoSpan);
      }
    }
    panel.castShadow = true;
    panel.receiveShadow = true;
    group.add(panel);
    if (isBottom) return group;
  }

  wrapper.updateMatrixWorld(true);
  const limitOffset = nativeBody ? createShellOffsetLimiter(wrapper, nativeBody, item.slot) : null;
  const clearWaist = underlayer && bottomShell && !bottomPanel
    ? createWaistLayerClearance(bottomShell, heightM, underlayer.yMax)
    : null;
  const pWorld = new THREE.Vector3();
  const nWorld = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const surfaceHem = panel ? waistY - 0.012 : yMin;

  wrapper.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry) return;
    if (
      isV3Garment(mesh) ||
      getFitCheckHeadPart(mesh) ||
      mesh.userData.fitCheckIndependentGarment
    ) return;
    if (skipRe.test(mesh.name || '')) return;

    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) return;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const index = geo.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;

    normalMat.getNormalMatrix(mesh.matrixWorld);

    // Precompute morphed world positions & normals once per vertex
    const vCount = posAttr.count;
    const worldPts = new Float32Array(vCount * 3);
    const worldNrms = new Float32Array(vCount * 3);
    const lowerBodyHeights = isBottom && mesh === nativeBody ? new Float32Array(vCount) : null;
    for (let i = 0; i < vCount; i++) {
      computeDeformedPosition(mesh, i, pWorld)
        .applyMatrix4(mesh.matrixWorld);
      if (lowerBodyHeights) lowerBodyHeights[i] = pWorld.y;

      computeDeformedNormal(mesh, i, nWorld)
        .applyMatrix3(normalMat)
        .normalize();

      let offset =
        baseOffset + getHemFlare(
          style, pWorld.y, heightM, sk
        );

      if (underlayer) {
        const transition = 0.04;

        const fadeIn = THREE.MathUtils.smoothstep(
          pWorld.y,
          underlayer.yMin - transition,
          underlayer.yMin
        );

        const fadeOut = 1 - THREE.MathUtils.smoothstep(
          pWorld.y,
          underlayer.yMax + 0.018,
          underlayer.yMax + 0.018 + transition
        );

        const sideFade = 1 - THREE.MathUtils.smoothstep(
          Math.abs(pWorld.x),
          bottomLimit,
          bottomLimit + 0.025
        );

        const clearance =
          bottomOffset +
          getHemFlare(
            bottomStyle, pWorld.y, heightM, sk
          ) +
          0.009;

        offset += Math.max(
          0, clearance - offset
        ) * fadeIn * fadeOut * sideFade;
      }

      if (limitOffset && pWorld.y >= surfaceHem - 0.06 && pWorld.y <= yMax + 0.06) {
        offset = limitOffset(pWorld, nWorld, offset);
      }
      pWorld.addScaledVector(nWorld, offset);
      clearWaist?.(pWorld);
      if (bottomPanel) clearDrapedPanel(pWorld, bottomPanel, 0.006);
      if (panel) clearDrapedPanel(pWorld, panel, 0.002, 0.040);
      pWorld.toArray(worldPts, i * 3);

      nWorld.toArray(worldNrms, i * 3);
    }

    const lowerBodyFaces = lowerBodyHeights
      ? selectLowerBodyTriangles(geo, lowerBodyHeights, yMax + 0.028)
      : null;
    const sideLimit = sleeveCut ?? (() => isBottom ? bottomLimit : maxAbsX);

    const planes = [
      (p) => p.y - surfaceHem,
      (p) => yMax - p.y,
    ];
    if (!lowerBodyFaces) planes.push(p => sideLimit(p) - p.x, p => sideLimit(p) + p.x);

    const outPos = [];
    const outNrm = [];
    const outUv = [];

    for (let t = 0; t < triCount; t++) {
      if (lowerBodyFaces && !lowerBodyFaces[t]) continue;
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      const vertices = [a, b, c].map((idx) =>
        readSurfaceVertex(worldPts, worldNrms, idx)
      );

      const clipped = clipSurfaceTriangle(vertices, planes, neckCutout);

      for (const vertex of clipped) {
        const { x: px, y: py, z: pz } = vertex.position;
        const { x: nx, y: ny, z: nz } = vertex.normal;

        outPos.push(px, py, pz);
        outNrm.push(nx, ny, nz);

        // Clean planar garment UVs: upright centered print for graphic, uniform repeat with zero chest pinch for weaves/prints
        if (isSinglePrint) {
          outUv.push(0.5 + px / (0.36 * sk), (py - yMin) / torsoSpan);
        } else {
          outUv.push(0.5 + px / (0.42 * sk), (py - yMin) / torsoSpan);
        }
      }
    }

    if (outPos.length < 9) return;
    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    shellGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNrm, 3));
    shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
    const shellMesh = new THREE.Mesh(shellGeo, mat);
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    group.add(shellMesh);
  });

  return group;
}

/**
 * Extracts a minimal dark athletic modesty layer (briefs/shorts + bandeau for female)
 * straight from the morphed GLB surface so the app remains tasteful in Base Form view.
 */
export function buildGlbModestyLayer(wrapper, metrics) {
  const heightM = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';
  const bands = isF
    ? [
        { yMin: 0.45 * heightM, yMax: 0.56 * heightM, maxX: 0.25 * metrics.skeletalScale },
        { yMin: 0.685 * heightM, yMax: 0.77 * heightM, maxX: 0.2 * metrics.skeletalScale },
      ]
    : [{ yMin: 0.44 * heightM, yMax: 0.56 * heightM, maxX: 0.25 * metrics.skeletalScale }];

  const mat = new THREE.MeshStandardMaterial({
    color: '#2c2f36',
    roughness: 0.85,
    side: THREE.DoubleSide,
  });

  const group = new THREE.Group();
  group.name = 'glb-modesty-layer';
  wrapper.updateMatrixWorld(true);
  const pWorld = new THREE.Vector3();
  const nWorld = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const offset = 0.010;

  wrapper.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    if (isV3Garment(mesh) || getFitCheckHeadPart(mesh)) return;
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const index = geo.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;
    normalMat.getNormalMatrix(mesh.matrixWorld);

    const vCount = posAttr.count;
    const wPts = new Float32Array(vCount * 3);
    const wNrm = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      computeDeformedPosition(mesh, i, pWorld).applyMatrix4(mesh.matrixWorld);
      computeDeformedNormal(mesh, i, nWorld).applyMatrix3(normalMat).normalize();
      wPts[i * 3] = pWorld.x;
      wPts[i * 3 + 1] = pWorld.y;
      wPts[i * 3 + 2] = pWorld.z;
      wNrm[i * 3] = nWorld.x;
      wNrm[i * 3 + 1] = nWorld.y;
      wNrm[i * 3 + 2] = nWorld.z;
    }

    for (const band of bands) {
      const radii = metrics.radiiScale || {};

      const isUpperBand =
        band.yMin > 0.60 * heightM;

      const regionalScale = isUpperBand
        ? (radii.chest || 1)
        : (radii.hip || 1);

      const bmi = Number.isFinite(metrics.bmi)
        ? metrics.bmi
        : 21.5;

      const weightFactor = Math.max(
        0,
        Math.min(1, (bmi - 21.5) / 28.5)
      );

      const adaptiveMaxX = band.maxX *
        Math.max(
          1,
          regionalScale * (1 + weightFactor * 0.30)
        );

      const outPos = [];
      const outNrm = [];
      for (let t = 0; t < triCount; t++) {
        const a = index ? index.getX(t * 3) : t * 3;
        const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
        const vertices = [a, b, c].map((idx) =>
          readSurfaceVertex(wPts, wNrm, idx)
        );

        const planes = [
          (p) => p.y - band.yMin,
          (p) => band.yMax - p.y,
          (p) => adaptiveMaxX - p.x,
          (p) => adaptiveMaxX + p.x,
        ];

        const clipped = clipSurfaceTriangle(vertices, planes);

        for (const vertex of clipped) {
          const normal = vertex.normal;

          const point = vertex.position.clone()
            .addScaledVector(normal, offset);

          outPos.push(point.x, point.y, point.z);
          outNrm.push(normal.x, normal.y, normal.z);
        }
      }
      if (outPos.length >= 9) {
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
        sg.setAttribute('normal', new THREE.Float32BufferAttribute(outNrm, 3));
        group.add(new THREE.Mesh(sg, mat));
      }
    }
  });

  return group;
}

/**
 * Creates an independent avatar instance.
 * Geometry belongs to the instance, while source materials
 * remain shared until applySkinToneToGlb replaces them.
 */
export function cloneGlbScene(gltf) {
  const cloned = gltf.scene.clone(true);

  cloned.traverse((obj) => {
    if (!obj.isMesh) return;

    if (obj.geometry) {
      obj.geometry = obj.geometry.clone();
    }

    if (obj.morphTargetInfluences) {
      obj.morphTargetInfluences =
        [...obj.morphTargetInfluences];
    }

    if (obj.morphTargetDictionary) {
      obj.morphTargetDictionary = {
        ...obj.morphTargetDictionary,
      };
    }
  });

  return cloned;
}
