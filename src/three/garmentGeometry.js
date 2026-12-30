import * as THREE from 'three';
import {
  buildLoftedGeometry,
  buildTaperedTube,
  evaluateTorsoPoint,
  getArmChain,
  getLegSection,
  getTorsoSection,
} from './humanGeometry';
import { createFabricBumpTexture, createFabricTexture } from '../utils/textures';
import { FIT_OPTIONS } from '../types/schema';

function getFitEase(fitPref = 'regular') {
  const found = FIT_OPTIONS.find((f) => f.id === fitPref);
  return found ? found.ease : 0.018;
}

export function makeFabricMaterial(item, repeatX = 2, repeatY = 2, doubleSide = false) {
  const pattern = item.pattern || 'cotton';
  const map = createFabricTexture({
    color: item.color || '#4b6e8c',
    pattern,
    customImage: item.customImage || null,
    repeatX,
    repeatY,
  });
  const bumpMap = createFabricBumpTexture(pattern, repeatX, repeatY);

  const rough =
    pattern === 'denim'
      ? 0.9
      : pattern === 'linen'
      ? 0.88
      : item.style === 'blazer'
      ? 0.74
      : 0.84;

  const bumpScale = pattern === 'denim' ? 0.008 : pattern === 'linen' ? 0.006 : 0.003;
  const sheenColor = new THREE.Color(item.color || '#4b6e8c').lerp(new THREE.Color('#ffffff'), 0.35);

  return new THREE.MeshPhysicalMaterial({
    map,
    bumpMap,
    bumpScale,
    roughness: rough,
    metalness: 0.0,
    sheen: item.style === 'blazer' ? 0.25 : 0.42,
    sheenRoughness: pattern === 'linen' ? 0.85 : 0.72,
    sheenColor,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function buildTorsoShell(metrics, tBottom, tTop, easeFn, rows = 26, segs = 44, vRepeat = 1.6, uRepeat = 2.0, capTop = false, capBottom = false) {
  const rings = [];
  for (let i = 0; i <= rows; i++) {
    const f = i / rows;
    const t = tBottom + f * (tTop - tBottom);
    const sec = getTorsoSection(t, metrics);
    const { ex, ez, flareZ = 0 } = easeFn(f, t, sec);
    const ring = [];
    for (let j = 0; j < segs; j++) {
      const theta = (j / segs) * Math.PI * 2;
      const p = evaluateTorsoPoint(sec, theta, metrics, ex, ez);
      if (flareZ !== 0) {
        p.x += Math.sin(theta) * flareZ;
        p.z += Math.cos(theta) * flareZ;
      }
      ring.push(p);
    }
    rings.push(ring);
  }
  return buildLoftedGeometry(rings, uRepeat, vRepeat, capBottom, capTop);
}

/**
 * Generates a parametric top garment (T-Shirt, Oversized Tee, Shirt, Kurta, Hoodie, Crop Top, Blazer)
 */
export function buildTopGroup(item, metrics, fitPref = 'regular') {
  const group = new THREE.Group();
  const H = metrics.heightCm / 100;
  const sk = metrics.skeletalScale;
  const baseEase = getFitEase(fitPref);
  const style = item.style || 'tshirt';
  const mat = makeFabricMaterial(item, item.customImage ? 1 : 2.1, item.customImage ? 1 : 1.7, true);
  // Keep graphic prints on the shirt torso only; sleeves get matching solid knit
  const sleeveMat =
    item.pattern === 'graphic' && !item.customImage
      ? makeFabricMaterial({ ...item, pattern: 'cotton' }, 1.6, 1.6, true)
      : mat;

  let tBottom = 0.562;
  let tTop = 0.836;
  let sleeveEnd = 0.34; // fraction along shoulder -> wrist
  let extraEase = baseEase;
  let flare = 0;

  if (style === 'oversized_tee') {
    tBottom = 0.538;
    extraEase = baseEase + 0.018;
    sleeveEnd = 0.44;
    flare = 0.016;
  } else if (style === 'croptop') {
    tBottom = 0.652;
    extraEase = Math.min(0.014, baseEase * 0.65);
    sleeveEnd = 0.22;
  } else if (style === 'kurta') {
    tBottom = 0.365; // mid-thigh / knee kurta
    extraEase = baseEase + 0.015;
    sleeveEnd = 0.86;
    flare = 0.048;
  } else if (style === 'shirt') {
    tBottom = 0.548;
    extraEase = baseEase + 0.008;
    sleeveEnd = 0.94;
  } else if (style === 'hoodie') {
    tBottom = 0.558;
    extraEase = baseEase + 0.022;
    sleeveEnd = 0.95;
  } else if (style === 'blazer') {
    tBottom = 0.528;
    extraEase = baseEase + 0.018;
    sleeveEnd = 0.95;
    flare = 0.018;
  }

  // Torso body shell (for kurta below t=0.45 we smoothly extend hip section with flared hem)
  const effectiveBottom = Math.max(0.452, tBottom);
  const torsoGeo = buildTorsoShell(
    metrics,
    effectiveBottom,
    tTop,
    (f, t) => {
      const collarPinch = t > 0.815 ? (1 - (t - 0.815) / 0.022) : 1;
      const ex = (0.008 + extraEase * collarPinch) + (1 - f) * flare * 0.35;
      const ez = (0.008 + extraEase * collarPinch) + (1 - f) * flare * 0.35;
      // Straighter drape from bust/chest to waist for relaxed/oversized/kurta/hoodie
      const straightBoost =
        ['oversized_tee', 'hoodie', 'kurta', 'shirt', 'blazer'].includes(style) && t < 0.72 && t > 0.50
          ? Math.sin(((0.72 - t) / 0.22) * Math.PI) * (style === 'oversized_tee' ? 0.016 : 0.010)
          : 0;
      return { ex: ex + straightBoost * 0.5, ez: ez + straightBoost };
    },
    28,
    46,
    item.customImage ? 1 : 1.7,
    item.customImage ? 1 : 2.1,
    false,
    false
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, mat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Subtle stitched hem trim band on non-kurta tops so bottom edge looks finished
  if (style !== 'kurta') {
    const hemSec = getTorsoSection(effectiveBottom, metrics);
    const hemEase = 0.009 + extraEase + flare * 0.35;
    const hemPts = [];
    for (let j = 0; j < 44; j++) {
      const theta = (j / 44) * Math.PI * 2;
      hemPts.push(evaluateTorsoPoint(hemSec, theta, metrics, hemEase, hemEase));
    }
    const hemCurve = new THREE.CatmullRomCurve3(hemPts, true);
    const hemMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(item.color || '#4b6e8c').multiplyScalar(0.86),
      roughness: 0.82,
    });
    const hemBand = new THREE.Mesh(new THREE.TubeGeometry(hemCurve, 44, 0.0055 * sk, 6, true), hemMat);
    group.add(hemBand);
  }

  // Extended Kurta skirt below hips (0.355 -> 0.508) with generous clearance so wide palazzo never clips
  if (style === 'kurta') {
    const hipSec = getTorsoSection(0.508, metrics);
    const skirtRings = [];
    for (let i = 0; i <= 14; i++) {
      const f = i / 14; // 0 = hem, 1 = hip join
      const t = 0.355 + f * (0.508 - 0.355);
      const y = t * H;
      const radSpread = (1 - f) * 0.072 * sk;
      const easeBase = extraEase + 0.036;
      const ring = [];
      for (let j = 0; j < 44; j++) {
        const theta = (j / 44) * Math.PI * 2;
        const p = evaluateTorsoPoint(hipSec, theta, metrics, easeBase + radSpread, easeBase + radSpread * 0.92);
        p.y = y;
        // Subtle fabric pleat ripple
        const wave = Math.sin(theta * 8) * (1 - f) * 0.004;
        p.x += Math.sin(theta) * wave;
        p.z += Math.cos(theta) * wave;
        ring.push(p);
      }
      skirtRings.push(ring);
    }
    const skMesh = new THREE.Mesh(buildLoftedGeometry(skirtRings, 2.2, 0.9, false, false), mat);
    skMesh.castShadow = true;
    skMesh.receiveShadow = true;
    group.add(skMesh);
  }

  // Sleeves hugging actual arm chain
  for (const side of [-1, 1]) {
    const chain = getArmChain(side, metrics);
    const curve = new THREE.CatmullRomCurve3([chain.shoulderPos, chain.elbowPos, chain.wristPos]);
    const pts = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      pts.push(curve.getPointAt((i / steps) * sleeveEnd));
    }

    const sleeveGeo = buildTaperedTube(
      pts,
      (u) => {
        const globalU = u * sleeveEnd;
        const baseR =
          globalU < 0.45
            ? chain.upperR + (chain.elbowR - chain.upperR) * (globalU / 0.45)
            : chain.elbowR + (chain.wristR - chain.elbowR) * ((globalU - 0.45) / 0.55);
        return baseR + 0.007 + extraEase * (style === 'oversized_tee' ? 0.68 : 0.55) + (1 - u) * 0.003;
      },
      18,
      20,
      false
    );
    const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Compact tailored shoulder seam cap (avoids boxy football-pad look)
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(chain.upperR + 0.006 + extraEase * 0.36, 18, 14),
      sleeveMat
    );
    cap.position.set(
      chain.shoulderPos.x - side * 0.004 * sk,
      chain.shoulderPos.y - 0.003 * sk,
      chain.shoulderPos.z
    );
    cap.scale.set(1.04, 1.0, 1.0);
    cap.castShadow = true;
    group.add(cap);
  }

  // Style-specific details (collar, buttons, hood, lapels, neckline trim)
  const collarSec = getTorsoSection(0.838, metrics);
  const darkerColor = new THREE.Color(item.color || '#4b6e8c').multiplyScalar(0.84);
  const trimMat = new THREE.MeshStandardMaterial({ color: darkerColor, roughness: 0.78 });

  if (style === 'shirt' || style === 'blazer') {
    // Crisp shirt collar ring
    const collarGeo = new THREE.TorusGeometry(collarSec.rx * 0.62, 0.014 * sk, 10, 28);
    collarGeo.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, style === 'blazer' ? trimMat : mat);
    collar.position.set(0, 0.846 * H, collarSec.zOff + 0.002);
    group.add(collar);

    // Center placket / buttons
    const placketTop = 0.825 * H;
    const placketBot = tBottom * H + 0.02;
    const pLen = placketTop - placketBot;
    const chestSec = getTorsoSection(0.72, metrics);
    const placket = new THREE.Mesh(
      new THREE.BoxGeometry(0.018 * sk, pLen, 0.008),
      trimMat
    );
    placket.position.set(0, (placketTop + placketBot) / 2, chestSec.rzf + extraEase + 0.009 + chestSec.zOff);
    group.add(placket);
  } else if (style === 'hoodie') {
    // Draped hood ring behind neck
    const hoodGeo = new THREE.TorusGeometry(collarSec.rx * 0.78, 0.028 * sk, 12, 26, Math.PI * 1.45);
    hoodGeo.rotateX(Math.PI / 2 + 0.25);
    hoodGeo.rotateZ(Math.PI * 0.78);
    const hood = new THREE.Mesh(hoodGeo, trimMat);
    hood.position.set(0, 0.838 * H, collarSec.zOff - 0.026 * sk);
    hood.castShadow = true;
    group.add(hood);

    // Subtle front kangaroo pocket accent
    const pocketSec = getTorsoSection(0.615, metrics);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18 * sk, 0.095 * sk, 0.012), trimMat);
    pocket.position.set(0, 0.615 * H, pocketSec.rzf + extraEase + 0.011 + pocketSec.zOff);
    group.add(pocket);
  } else {
    // Clean crew neckline rib
    const neckGeo = new THREE.TorusGeometry(collarSec.rx * 0.56, 0.009 * sk, 8, 28);
    neckGeo.rotateX(Math.PI / 2 + 0.08);
    const neck = new THREE.Mesh(neckGeo, trimMat);
    neck.position.set(0, 0.835 * H, collarSec.zOff + 0.006);
    group.add(neck);
  }

  return group;
}

/**
 * Generates parametric bottoms (Jeans, Trousers, Palazzo, Skirt, Joggers, Shorts)
 */
export function buildBottomGroup(item, metrics, fitPref = 'regular') {
  const group = new THREE.Group();
  const H = metrics.heightCm / 100;
  const sk = metrics.skeletalScale;
  const baseEase = getFitEase(fitPref);
  const style = item.style || 'jeans';
  const mat = makeFabricMaterial(item, 1.8, 2.0, true);

  const isSkirt = style === 'skirt';
  const tWaist = isSkirt || style === 'palazzo' ? 0.618 : 0.585;

  if (isSkirt) {
    // Smooth flowing A-line Midi Skirt from waist (0.618) down to mid-calf (0.215) with zero hip step
    const hipSec = getTorsoSection(0.51, metrics);
    const waistSec = getTorsoSection(tWaist, metrics);
    const rings = [];
    const rows = 28;
    const segs = 48;
    for (let i = 0; i <= rows; i++) {
      const f = i / rows; // 0 = hem, 1 = waist
      const t = 0.215 + f * (tWaist - 0.215);
      const y = t * H;
      const hipFrac = Math.min(1, Math.max(0, (t - 0.50) / (tWaist - 0.50)));
      const smoothSec = {
        ...hipSec,
        y,
        rx: hipSec.rx + (waistSec.rx - hipSec.rx) * hipFrac,
        rzf: hipSec.rzf + (waistSec.rzf - hipSec.rzf) * hipFrac,
        rzb: hipSec.rzb + (waistSec.rzb - hipSec.rzb) * hipFrac,
        zOff: hipSec.zOff + (waistSec.zOff - hipSec.zOff) * hipFrac,
        hipZone: hipSec.hipZone * (1 - hipFrac * 0.6),
      };
      const flare = Math.pow(1 - f, 0.92) * (0.125 * sk + baseEase * 1.1);
      const ring = [];
      for (let j = 0; j < segs; j++) {
        const theta = (j / segs) * Math.PI * 2;
        const p = evaluateTorsoPoint(smoothSec, theta, metrics, 0.011 + baseEase * 0.5 + flare, 0.011 + baseEase * 0.5 + flare * 0.88);
        p.y = y;
        const pleat = Math.sin(theta * 12) * Math.pow(1 - f, 1.25) * 0.009;
        p.x += Math.sin(theta) * pleat;
        p.z += Math.cos(theta) * pleat;
        ring.push(p);
      }
      rings.push(ring);
    }
    const skirtMesh = new THREE.Mesh(buildLoftedGeometry(rings, 2.4, 1.6, false, false), mat);
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    group.add(skirtMesh);
    return group;
  }

  // Waist & pelvis yoke (0.454 to tWaist) overlapping smoothly over base layer & upper legs
  const pelvisGeo = buildTorsoShell(
    metrics,
    0.454,
    tWaist,
    () => ({ ex: 0.012 + baseEase * 0.54, ez: 0.012 + baseEase * 0.54 }),
    14,
    42,
    0.6,
    2.0,
    false,
    false
  );
  const pelvisMesh = new THREE.Mesh(pelvisGeo, mat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  group.add(pelvisMesh);

  // Subtle waistband belt ring
  const bandColor = new THREE.Color(item.color || '#3f5f82').multiplyScalar(0.8);
  const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.72 });
  const bandRings = [];
  for (let i = 0; i <= 3; i++) {
    const t = tWaist - 0.022 + (i / 3) * 0.022;
    const sec = getTorsoSection(t, metrics);
    const ring = [];
    for (let j = 0; j < 38; j++) {
      ring.push(evaluateTorsoPoint(sec, (j / 38) * Math.PI * 2, metrics, 0.012 + baseEase * 0.52, 0.012 + baseEase * 0.52));
    }
    bandRings.push(ring);
  }
  group.add(new THREE.Mesh(buildLoftedGeometry(bandRings, 1, 0.2, false, false), bandMat));

  // Individual pant legs
  const legBottomT = style === 'shorts' ? 0.325 : style === 'joggers' ? 0.068 : 0.056;
  for (const side of [-1, 1]) {
    const rows = 20;
    const segs = 26;
    const rings = [];
    for (let i = 0; i <= rows; i++) {
      const f = i / rows; // 0 = hem, 1 = thigh join
      const t = legBottomT + f * (0.502 - legBottomT);
      const ls = getLegSection(Math.min(0.495, t), side, metrics);

      let legEase = 0.011 + baseEase * 0.65;
      if (style === 'palazzo') {
        legEase = 0.016 + baseEase * 0.68 + (1 - f) * 0.056 * sk;
      } else if (style === 'trousers') {
        legEase = 0.014 + baseEase * 0.65 + (1 - f) * 0.018 * sk;
      } else if (style === 'joggers') {
        legEase = f < 0.08 ? 0.006 : 0.016 + baseEase * 0.58;
      } else if (style === 'jeans') {
        legEase = 0.010 + baseEase * 0.55 + (1 - f) * 0.006;
      }

      const ring = [];
      for (let j = 0; j < segs; j++) {
        const theta = (j / segs) * Math.PI * 2;
        const p = new THREE.Vector3(
          ls.cx + Math.sin(theta) * (ls.rx + legEase),
          ls.y,
          ls.zOff + Math.cos(theta) * (ls.rz + legEase)
        );
        ring.push(p);
      }
      rings.push(ring);
    }
    const legMesh = new THREE.Mesh(buildLoftedGeometry(rings, 1.4, 1.8, false, false), mat);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    group.add(legMesh);

    // Subtle ankle/hem cuff band so bottom openings look crisp from every camera angle
    const hemRing = rings[0];
    if (hemRing && hemRing.length > 3) {
      const cuffCurve = new THREE.CatmullRomCurve3(hemRing, true);
      const cuffBand = new THREE.Mesh(
        new THREE.TubeGeometry(cuffCurve, 26, (style === 'joggers' ? 0.0085 : 0.0045) * sk, 6, true),
        bandMat
      );
      group.add(cuffBand);
    }
  }

  return group;
}

/**
 * Generates parametric one-piece dresses (A-Line Midi, Flared Mini, Tube Mini, Anarkali Gown)
 */
export function buildDressGroup(item, metrics, fitPref = 'regular') {
  const group = new THREE.Group();
  const H = metrics.heightCm / 100;
  const sk = metrics.skeletalScale;
  const baseEase = getFitEase(fitPref);
  const style = item.style || 'midi_dress';
  const hasCustomImg = Boolean(item.customImage);
  const mat = makeFabricMaterial(item, hasCustomImg ? 1 : 2.2, hasCustomImg ? 1 : 2.0, true);

  const isAnarkali = style === 'anarkali';
  const isMini = style === 'mini_dress' || style === 'tube_dress';
  const isTube = style === 'tube_dress';

  const tWaist = 0.605;
  const tBodiceTop = isTube ? 0.768 : 0.822;
  const tHem = isAnarkali ? 0.115 : isMini ? 0.37 : 0.245;

  // Fitted bodice down to natural waist
  const bodiceGeo = buildTorsoShell(
    metrics,
    tWaist - 0.008,
    tBodiceTop,
    (f, t) => {
      const collarPinch = !isTube && t > 0.802 ? 1 - (t - 0.802) / 0.026 : 1;
      const e = 0.007 + baseEase * 0.48 * collarPinch;
      return { ex: e, ez: e };
    },
    24,
    48,
    hasCustomImg ? 1 : 1.0,
    hasCustomImg ? 1 : 2.0,
    false,
    false
  );
  const bodiceMesh = new THREE.Mesh(bodiceGeo, mat);
  bodiceMesh.castShadow = true;
  bodiceMesh.receiveShadow = true;
  group.add(bodiceMesh);

  // Subtle top neckline band for strapless tube dress so upper edge looks tailored
  const accent = new THREE.Color(item.color || '#d4a3a0').multiplyScalar(0.8);
  const trimMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.72 });
  if (isTube) {
    const topSec = getTorsoSection(tBodiceTop, metrics);
    const topPts = [];
    for (let j = 0; j < 44; j++) {
      const theta = (j / 44) * Math.PI * 2;
      const p = evaluateTorsoPoint(topSec, theta, metrics, 0.007 + baseEase * 0.48, 0.007 + baseEase * 0.48);
      topPts.push(p);
    }
    const topBand = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts, true), 44, 0.005 * sk, 6, true),
      trimMat
    );
    group.add(topBand);
  }

  // Smooth continuous skirt section — interpolates waist -> hip -> flared hem with zero ledge/pinch
  const waistSec = getTorsoSection(tWaist, metrics);
  const hipSec = getTorsoSection(0.508, metrics);
  const maxFlare = isAnarkali ? 0.20 * sk : isMini ? 0.068 * sk : 0.125 * sk;
  const rows = 28;
  const segs = 54;
  const rings = [];

  for (let i = 0; i <= rows; i++) {
    const f = i / rows; // 0 = hem, 1 = waist seam
    const t = tHem + f * (tWaist - tHem);
    const y = t * H;

    // Smoothly transition base radii from hipSec (below 0.508) to waistSec (at tWaist)
    const waistBlend = Math.min(1, Math.max(0, (t - 0.508) / (tWaist - 0.508)));
    const smoothW = waistBlend * waistBlend * (3 - 2 * waistBlend);

    // Below hips, keep a smooth monotonic A-line curve (never snap back to narrow lower torso!)
    const belowHipFrac = Math.min(1, Math.max(0, (0.508 - t) / (0.508 - tHem)));
    const flare = Math.pow(belowHipFrac, 0.9) * (maxFlare + baseEase * 0.8);

    const baseEaseRing = 0.009 + baseEase * 0.48;
    const rxBase = hipSec.rx + (waistSec.rx - hipSec.rx) * smoothW;
    const rzfBase = hipSec.rzf + (waistSec.rzf - hipSec.rzf) * smoothW;
    const rzbBase = hipSec.rzb + (waistSec.rzb - hipSec.rzb) * smoothW;
    const zOffBase = hipSec.zOff + (waistSec.zOff - hipSec.zOff) * smoothW;

    const smoothSec = {
      y,
      rx: rxBase,
      rzf: rzfBase,
      rzb: rzbBase,
      zOff: zOffBase,
      bustZone: 0,
      hipZone: hipSec.hipZone * (1 - smoothW) * (1 - belowHipFrac * 0.85),
      t,
      H,
    };

    const foldCount = isAnarkali ? 16 : isMini ? 10 : 12;
    const foldAmp = (isAnarkali ? 0.014 : isMini ? 0.007 : 0.01) * Math.pow(belowHipFrac, 1.1);

    const ring = [];
    for (let j = 0; j < segs; j++) {
      const theta = (j / segs) * Math.PI * 2;
      const p = evaluateTorsoPoint(
        smoothSec,
        theta,
        metrics,
        baseEaseRing + flare,
        baseEaseRing + flare * 0.9
      );
      p.y = y;
      const wave = Math.sin(theta * foldCount) * foldAmp;
      p.x += Math.sin(theta) * wave;
      p.z += Math.cos(theta) * wave;
      ring.push(p);
    }
    rings.push(ring);
  }
  const skirtMesh = new THREE.Mesh(
    buildLoftedGeometry(rings, hasCustomImg ? 1 : 2.6, hasCustomImg ? 1 : 1.8, false, false),
    mat
  );
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // Subtle waist seam trim hugging the exact dress waist contour
  const waistPts = [];
  for (let j = 0; j < 44; j++) {
    const theta = (j / 44) * Math.PI * 2;
    waistPts.push(
      evaluateTorsoPoint(waistSec, theta, metrics, 0.009 + baseEase * 0.48, 0.009 + baseEase * 0.48)
    );
  }
  const belt = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(waistPts, true), 44, 0.0055 * sk, 6, true),
    trimMat
  );
  group.add(belt);

  // Sleeves (none for strapless tube dress; cap sleeves for mini/midi; 3/4 for Anarkali)
  if (!isTube) {
    const sleeveEnd = isAnarkali ? 0.68 : 0.22;
    for (const side of [-1, 1]) {
      const chain = getArmChain(side, metrics);
      const curve = new THREE.CatmullRomCurve3([chain.shoulderPos, chain.elbowPos, chain.wristPos]);
      const pts = [];
      for (let i = 0; i <= 8; i++) pts.push(curve.getPointAt((i / 8) * sleeveEnd));
      const sleeveGeo = buildTaperedTube(
        pts,
        (u) => {
          const g = u * sleeveEnd;
          const br = g < 0.45 ? chain.upperR + (chain.elbowR - chain.upperR) * (g / 0.45) : chain.elbowR;
          return br + 0.007 + baseEase * 0.4;
        },
        14,
        18,
        false
      );
      const sl = new THREE.Mesh(sleeveGeo, mat);
      sl.castShadow = true;
      group.add(sl);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(chain.upperR + 0.009 + baseEase * 0.35, 16, 12),
        mat
      );
      cap.position.copy(chain.shoulderPos);
      cap.scale.set(1.04, 1.06, 1.0);
      group.add(cap);
    }
  }

  return group;
}
