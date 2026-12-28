import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createFabricBumpTexture, createFabricTexture } from '../utils/textures';
import { FIT_OPTIONS } from '../types/schema';

const loader = new GLTFLoader();
const defaultUrlCache = new Map(); // url -> successfully loaded glTF

/**
 * Checks if a default GLB asset exists in public/models/ and loads it once.
 * Returns null cleanly if missing so the viewport falls back to the procedural mannequin.
 */
export async function loadDefaultGlbAvatar(
  gender = 'female',
  onProgress = undefined,
) {
  const url = `/models/${gender === 'male' ? 'male' : 'female'}.glb`;

  if (defaultUrlCache.has(url)) {
    return defaultUrlCache.get(url);
  }

  try {
    const head = await fetch(url, {
      method: 'HEAD',
      cache: 'no-store',
    });

    const ct = head.headers.get('content-type') || '';

    // Reject missing assets and SPA HTML fallback responses.
    if (!head.ok || ct.includes('text/html')) {
      return null;
    }

    const gltf = await loader.loadAsync(url, onProgress);

    // Cache successful downloads only.
    defaultUrlCache.set(url, gltf);

    return gltf;
  } catch (error) {
    console.error('[GLB loader] Model loading failed:', url, error);
    return null;
  }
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
      const val = targetValue(name);
      if (val !== null) {
        obj.morphTargetInfluences[idx] = val;
        matched.add(name);
      }
    }
  });

  return Array.from(matched);
}

/**
 * Scales & grounds a cloned GLB avatar so its feet rest cleanly at y = 0, centered at x/z = 0,
 * matching the user's exact height in meters.
 */
export function normalizeGlbAvatar(root, heightCm = 165) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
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

    const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = origMats.map((m) => {
      if (!m || !m.clone) return m;
      const label = `${obj.name || ''} ${m.name || ''}`;
      if (!skipRe.test(label) && !m.map) {
        const warmSheen = new THREE.Color(skinTone.hex).lerp(new THREE.Color('#ffdfd0'), 0.42);
        return new THREE.MeshPhysicalMaterial({
          color: skinTone.hex,
          roughness: 0.56,
          metalness: 0.0,
          sheen: 0.22,
          sheenRoughness: 0.72,
          sheenColor: warmSheen,
          clearcoat: 0.04,
          clearcoatRoughness: 0.82,
        });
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
 * clamping boundary vertices to smooth cut planes (razor-clean hems, cuffs, necklines) and
 * excluding arms/hands from bottoms. Uses clean cylindrical/planar UVs so prints never mirror.
 */
export function buildShellGarmentFromModel(wrapper, item, metrics, fitPref = 'regular') {
  const fit = FIT_OPTIONS.find((f) => f.id === fitPref);
  const baseEase = fit ? fit.ease : 0.018;
  const style = item.style || 'tshirt';
  const styleEase =
    style === 'oversized_tee'
      ? 0.014
      : style === 'hoodie' || style === 'blazer'
      ? 0.013
      : style === 'kurta'
      ? 0.012
      : style === 'palazzo'
      ? 0.01
      : 0.004;
  // Extra clearance for tops worn over bottoms so waistbands never poke through
  const layerLift = item.slot === 'top' ? 0.008 : 0.0;
  const baseOffset = baseEase * 0.65 + styleEase + 0.006 + layerLift;

  const heightM = metrics.heightCm / 100;
  const sk = metrics.skeletalScale;
  const { yMin, yMax, maxArmX, isBottom } = getSlotBounds(item, heightM);
  const maxAbsX = maxArmX * sk * (1 + (metrics.softFactor || 0) * 0.22);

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

  wrapper.updateMatrixWorld(true);
  const pWorld = new THREE.Vector3();
  const nWorld = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const torsoSpan = Math.max(0.1, yMax - yMin);

  wrapper.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry) return;
    if (skipRe.test(mesh.name || '')) return;

    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) return;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const normAttr = geo.attributes.normal;
    const index = geo.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;

    normalMat.getNormalMatrix(mesh.matrixWorld);

    // Precompute morphed world positions & normals once per vertex
    const vCount = posAttr.count;
    const worldPts = new Float32Array(vCount * 3);
    const worldNrms = new Float32Array(vCount * 3);
    const inside = new Uint8Array(vCount);

    for (let i = 0; i < vCount; i++) {
      computeDeformedPosition(mesh, i, pWorld).applyMatrix4(mesh.matrixWorld);
      nWorld.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      worldPts[i * 3] = pWorld.x;
      worldPts[i * 3 + 1] = pWorld.y;
      worldPts[i * 3 + 2] = pWorld.z;
      worldNrms[i * 3] = nWorld.x;
      worldNrms[i * 3 + 1] = nWorld.y;
      worldNrms[i * 3 + 2] = nWorld.z;

      const absX = Math.abs(pWorld.x);
      // For bottoms, exclude hands/wrists hanging outward beside the hips/thighs!
      const inArmRegion = isBottom
        ? pWorld.y >= 0.34 * heightM && absX > 0.22 * sk * (1 + (metrics.softFactor || 0) * 0.24)
        : absX > maxAbsX && pWorld.y < 0.78 * heightM;
      const inHead = pWorld.y > yMax;
      inside[i] = pWorld.y >= yMin && !inHead && !inArmRegion ? 1 : 0;
    }

    // Track triangle inclusion and smooth cut-plane snapping to remove jagged sawtooth edges
    const outPos = [];
    const outNrm = [];
    const outUv = [];
    for (let t = 0; t < triCount; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      const countIn = inside[a] + inside[b] + inside[c];
      // Include straddling triangles (countIn >= 1) and clamp outside vertices to exact cut planes
      // so every hem, neckline, cuff, and ankle forms an unbroken straight edge (zero sawtooth!)
      if (countIn < 1) continue;
      if (isBottom) {
        const isArmTri = [a, b, c].some((idx) => {
          const y = worldPts[idx * 3 + 1];
          return y >= 0.34 * heightM && Math.abs(worldPts[idx * 3]) > 0.245 * sk * (1 + (metrics.softFactor || 0) * 0.24);
        });
        if (isArmTri) continue;
      }

      for (const idx of [a, b, c]) {
        let px = worldPts[idx * 3];
        let py = worldPts[idx * 3 + 1];
        let pz = worldPts[idx * 3 + 2];
        const nx = worldNrms[idx * 3];
        const ny = worldNrms[idx * 3 + 1];
        const nz = worldNrms[idx * 3 + 2];

        // Snap straddling boundary vertices onto crisp horizontal / sleeve cut planes
        if (py < yMin) py = yMin;
        if (py > yMax) py = yMax;
        if (!isBottom && py < 0.78 * heightM && Math.abs(px) > maxAbsX) {
          px = Math.sign(px) * maxAbsX;
        }

        // Subtle palazzo / kurta hem drape flare below hips
        let localOffset = baseOffset;
        if (style === 'palazzo' && py < 0.45 * heightM) {
          localOffset += ((0.45 * heightM - py) / (0.4 * heightM)) * 0.032 * sk;
        } else if (style === 'kurta' && py < 0.50 * heightM) {
          localOffset += ((0.50 * heightM - py) / (0.14 * heightM)) * 0.024 * sk;
        } else if (style === 'trousers' && py < 0.42 * heightM) {
          localOffset += ((0.42 * heightM - py) / (0.37 * heightM)) * 0.012 * sk;
        }

        const fx = px + nx * localOffset;
        const fy = py + ny * localOffset;
        const fz = pz + nz * localOffset;
        outPos.push(fx, fy, fz);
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
  const offset = 0.004;

  wrapper.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const normAttr = geo.attributes.normal;
    const index = geo.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;
    normalMat.getNormalMatrix(mesh.matrixWorld);

    const vCount = posAttr.count;
    const wPts = new Float32Array(vCount * 3);
    const wNrm = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      computeDeformedPosition(mesh, i, pWorld).applyMatrix4(mesh.matrixWorld);
      nWorld.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      wPts[i * 3] = pWorld.x;
      wPts[i * 3 + 1] = pWorld.y;
      wPts[i * 3 + 2] = pWorld.z;
      wNrm[i * 3] = nWorld.x;
      wNrm[i * 3 + 1] = nWorld.y;
      wNrm[i * 3 + 2] = nWorld.z;
    }

    for (const band of bands) {
      const outPos = [];
      const outNrm = [];
      for (let t = 0; t < triCount; t++) {
        const a = index ? index.getX(t * 3) : t * 3;
        const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
        const ok = (idx) => {
          const y = wPts[idx * 3 + 1];
          const x = Math.abs(wPts[idx * 3]);
          return y >= band.yMin && y <= band.yMax && x <= band.maxX;
        };
        if ((ok(a) ? 1 : 0) + (ok(b) ? 1 : 0) + (ok(c) ? 1 : 0) < 2) continue;
        for (const idx of [a, b, c]) {
          outPos.push(
            wPts[idx * 3] + wNrm[idx * 3] * offset,
            wPts[idx * 3 + 1] + wNrm[idx * 3 + 1] * offset,
            wPts[idx * 3 + 2] + wNrm[idx * 3 + 2] * offset
          );
          outNrm.push(wNrm[idx * 3], wNrm[idx * 3 + 1], wNrm[idx * 3 + 2]);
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
 * Clones a GLTF scene safely (preserving morph targets and geometry references).
 */
export function cloneGlbScene(gltf) {
  return gltf.scene.clone(true);
}
