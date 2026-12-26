import * as THREE from 'three';
import { createTorsoAnatomyBumpMap } from '../utils/textures';

/**
 * Shared parametric cross-section library.
 * Both human skin meshes AND garment meshes sample these exact functions
 * so clothes naturally hug or drape over EVERY height, weight & body shape with zero clipping.
 */

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Piecewise linear + smoothstep interpolation over station array [{ t, ...values }].
 */
function sampleStations(stations, t) {
  if (t <= stations[0].t) return stations[0];
  if (t >= stations[stations.length - 1].t) return stations[stations.length - 1];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (t - a.t) / (b.t - a.t);
      const s = f * f * (3 - 2 * f);
      const out = { t };
      for (const k of Object.keys(a)) {
        if (k === 't') continue;
        out[k] = a[k] + (b[k] - a[k]) * s;
      }
      return out;
    }
  }
  return stations[stations.length - 1];
}

/**
 * Returns torso cross-section parameters at normalized height fraction `t` (0=feet, 1=crown).
 *rx = half-width (X), rzFront = anterior depth (+Z), rzBack = posterior depth (-Z).
 */
export function getTorsoSection(t, metrics) {
  const H = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';
  const sk = metrics.skeletalScale;
  const r = metrics.radiiScale;

  // Anatomically distinct male vs female base silhouettes with natural S-curve spinal posture
  const rawStations = isF
    ? [
        { t: 0.445, rx: 0.130, rzf: 0.080, rzb: 0.096, zOff: -0.004 }, // lower pelvis
        { t: 0.476, rx: 0.160, rzf: 0.098, rzb: 0.126, zOff: -0.008 }, // lower glute
        { t: 0.506, rx: 0.174, rzf: 0.105, rzb: 0.136, zOff: -0.010 }, // hip apex (wider than male)
        { t: 0.548, rx: 0.160, rzf: 0.102, rzb: 0.115, zOff: -0.004 }, // iliac crest
        { t: 0.592, rx: 0.136, rzf: 0.094, rzb: 0.090, zOff: 0.004 },  // low waist
        { t: 0.632, rx: 0.125, rzf: 0.089, rzb: 0.083, zOff: 0.007 },  // natural waist (realistic curve)
        { t: 0.678, rx: 0.134, rzf: 0.095, rzb: 0.089, zOff: 0.005 },  // underbust ribs
        { t: 0.728, rx: 0.148, rzf: 0.118, rzb: 0.096, zOff: 0.006 },  // bust apex
        { t: 0.772, rx: 0.152, rzf: 0.100, rzb: 0.098, zOff: 0.001 },  // upper chest
        { t: 0.808, rx: 0.158, rzf: 0.081, rzb: 0.084, zOff: -0.002 }, // softer narrower shoulders
        { t: 0.838, rx: 0.102, rzf: 0.063, rzb: 0.066, zOff: -0.001 }, // delicate trapezius slope
        { t: 0.862, rx: 0.049, rzf: 0.050, rzb: 0.052, zOff: 0.004 },  // neck base
        { t: 0.896, rx: 0.044, rzf: 0.045, rzb: 0.046, zOff: 0.008 },  // slender neck top
      ]
    : [
        { t: 0.445, rx: 0.124, rzf: 0.084, rzb: 0.092, zOff: -0.002 }, // lower pelvis
        { t: 0.478, rx: 0.148, rzf: 0.098, rzb: 0.112, zOff: -0.005 }, // glute
        { t: 0.512, rx: 0.154, rzf: 0.104, rzb: 0.114, zOff: -0.005 }, // narrower straight hips
        { t: 0.558, rx: 0.150, rzf: 0.106, rzb: 0.104, zOff: 0.001 },  // pelvis
        { t: 0.608, rx: 0.144, rzf: 0.105, rzb: 0.096, zOff: 0.004 },  // low waist
        { t: 0.642, rx: 0.146, rzf: 0.106, rzb: 0.096, zOff: 0.005 },  // firm straight waist
        { t: 0.692, rx: 0.168, rzf: 0.116, rzb: 0.106, zOff: 0.004 },  // expanding ribcage (V-taper)
        { t: 0.742, rx: 0.192, rzf: 0.130, rzb: 0.118, zOff: 0.003 },  // broad pectoral shelf
        { t: 0.785, rx: 0.205, rzf: 0.120, rzb: 0.118, zOff: 0.001 },  // upper chest/lats
        { t: 0.816, rx: 0.214, rzf: 0.095, rzb: 0.098, zOff: -0.002 }, // broad square shoulders
        { t: 0.844, rx: 0.140, rzf: 0.076, rzb: 0.080, zOff: -0.002 }, // strong trapezius
        { t: 0.866, rx: 0.068, rzf: 0.066, rzb: 0.068, zOff: 0.004 },  // thick neck base
        { t: 0.896, rx: 0.061, rzf: 0.060, rzb: 0.061, zOff: 0.007 },  // neck top
      ];

  const base = sampleStations(rawStations, t);

  // Blend radial multiplier smoothly across vertical regions
  const hipW = 1 - smoothstep(0.51, 0.60, t);
  const waistW = smoothstep(0.51, 0.61, t) * (1 - smoothstep(0.64, 0.73, t));
  const chestW = smoothstep(0.65, 0.735, t) * (1 - smoothstep(0.79, 0.85, t));
  const shW = smoothstep(0.77, 0.825, t) * (1 - smoothstep(0.845, 0.875, t));
  const neckW = smoothstep(0.845, 0.87, t);

  const wSum = hipW + waistW + chestW + shW + neckW || 1;
  const rxMult =
    (hipW * r.hip + waistW * r.waist + chestW * r.chest + shW * r.shoulder + neckW * (0.94 + 0.12 * metrics.massScale)) / wSum;
  const zMult =
    (hipW * r.hip + waistW * Math.pow(r.waist, 1.08) + chestW * r.chest + shW * r.shoulder * 0.92 + neckW * (0.94 + 0.10 * metrics.massScale)) / wSum;

  // Anterior belly curve grows realistically with higher BMI & soft-mid shape
  const softF = metrics.softFactor ?? Math.max(0, Math.min(1, (metrics.bmi - 22.5) / 10.5));
  const skinnyF = metrics.skinnyFactor ?? Math.max(0, Math.min(1, (21.5 - metrics.bmi) / 5.0));
  const bellyZone = smoothstep(0.50, 0.61, t) * (1 - smoothstep(0.64, 0.73, t));
  const shapeBellyBoost = metrics.shape === 'apple' ? 0.028 : 0;
  const bellyExtra = bellyZone * (softF * (isF ? 0.036 : 0.052) + shapeBellyBoost) * sk;

  // Soft lateral love-handle / flank rounding at higher weights (replaces athletic V-taper)
  const flankZone = smoothstep(0.53, 0.61, t) * (1 - smoothstep(0.65, 0.72, t));
  const flankExtra = flankZone * softF * (isF ? 0.018 : 0.024) * sk;

  // Bust grows subtly with mass; leaner BMI stays firmer/smaller
  const bustZone = isF ? smoothstep(0.672, 0.726, t) * (1 - smoothstep(0.736, 0.782, t)) : 0;
  const bustExtra = isF ? bustZone * (0.012 + 0.018 * Math.min(1.45, r.chest) - 0.006 * skinnyF) * sk : 0;

  // Subtle neck thickening on heavier builds & slender neck on skinny builds
  const neckZone = smoothstep(0.84, 0.87, t);
  const neckExtra = neckZone * (softF * 0.010 - skinnyF * 0.004) * sk;

  return {
    y: t * H,
    rx: base.rx * sk * rxMult + flankExtra + neckExtra,
    rzf: base.rzf * sk * zMult + bellyExtra + bustExtra + neckExtra * 0.8,
    rzb: base.rzb * sk * zMult + softF * flankZone * 0.012 * sk + neckExtra * 0.6,
    zOff: base.zOff * H,
    bustZone,
    hipZone: smoothstep(0.45, 0.51, t) * (1 - smoothstep(0.53, 0.61, t)),
    t,
    H,
  };
}

/**
 * Evaluates a single 3D point on the torso contour at angle `theta` (0 = +Z front, PI/2 = +X right).
 * Visible muscle relief (pectorals, sternum, abs, obliques, clavicles) scales directly by
 * `metrics.muscleDef` so athletic/lean builds look sculpted and heavier builds smoothly soften.
 */
export function evaluateTorsoPoint(sec, theta, metrics, easeX = 0, easeZ = 0) {
  const isF = metrics.gender === 'female';
  const mDef = metrics.muscleDef ?? 0.5;
  const softF = metrics.softFactor ?? 0;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  let rz = cosT >= 0 ? sec.rzf : sec.rzb;
  let rx = sec.rx;

  // Male upper torso is broad & square when lean/athletic, softening/rounding as weight rises
  const upperBand = smoothstep(0.62, 0.78, sec.t);
  const squareAmp = isF
    ? 0.012 * (1 - softF * 0.5)
    : (0.032 + 0.048 * upperBand) * (1 - softF * 0.58);
  const squarish = 1 + squareAmp * Math.sin(2 * theta) * Math.sin(2 * theta);
  rx *= squarish;
  rz *= squarish;

  // Only sculpt anatomical muscle cuts onto bare skin / snug fit (never dent loose clothes!)
  if (easeZ < 0.024) {
    const skinBlend = 1 - smoothstep(0.006, 0.024, easeZ);

    if (cosT > 0.12) {
      if (isF && sec.bustZone > 0.01) {
        // Soft rounded teardrop bust contour
        const dualPeak = Math.pow(Math.abs(Math.sin(theta * 2)), 0.72) * Math.pow(cosT, 1.32);
        rz += sec.bustZone * dualPeak * 0.026 * metrics.skeletalScale * skinBlend;
      } else if (!isF) {
        // Defined male pectoral shelves & sternum groove — fades smoothly when heavier (mDef -> 0)
        const pecZone = smoothstep(0.695, 0.742, sec.t) * (1 - smoothstep(0.768, 0.805, sec.t));
        if (pecZone > 0.01 && mDef > 0.05) {
          const dualPec = Math.pow(Math.abs(Math.sin(theta * 2)), 0.52) * Math.pow(cosT, 1.15);
          rz += pecZone * dualPec * 0.019 * mDef * metrics.skeletalScale * skinBlend;
          if (cosT > 0.90) {
            rz -= pecZone * 0.0065 * mDef * metrics.skeletalScale * skinBlend;
          }
        }
        // Subtle 3-tier rectus abdominis (6-pack) + linea alba center groove
        const abZone = smoothstep(0.555, 0.585, sec.t) * (1 - smoothstep(0.675, 0.705, sec.t));
        if (abZone > 0.01 && mDef > 0.12 && cosT > 0.72) {
          const abCenter = Math.pow((cosT - 0.72) / 0.28, 0.75);
          const absWave = 0.5 + 0.5 * Math.sin(((sec.t - 0.56) / 0.13) * Math.PI * 5);
          const dualAb = Math.abs(Math.sin(theta * 2.5));
          rz += abZone * abCenter * dualAb * absWave * 0.0065 * mDef * metrics.skeletalScale * skinBlend;
          if (cosT > 0.96) {
            rz -= abZone * 0.004 * mDef * metrics.skeletalScale * skinBlend;
          }
        }
      }

      // Subtle clavicle ridge on lean / athletic builds (both genders)
      if (cosT > 0.32 && sec.t > 0.794 && sec.t < 0.822 && easeZ < 0.004) {
        const clavZone = Math.sin(((sec.t - 0.794) / 0.028) * Math.PI);
        const clavWing = Math.pow(Math.abs(Math.sin(theta * 2)), 0.6) * cosT;
        const clavAmt = (0.35 + 0.65 * Math.max(mDef, metrics.skinnyFactor || 0)) * (1 - softF * 0.85);
        rz += clavZone * clavWing * 0.0055 * clavAmt * metrics.skeletalScale;
      }
    }

    // Posterior glute & back shoulder-blade contour
    if (cosT < -0.18) {
      if (sec.hipZone > 0.01) {
        const dualGlute = Math.pow(Math.abs(Math.sin(theta * 2)), 0.6) * Math.pow(-cosT, 1.28);
        const gluteAmp = isF ? 0.022 : 0.013;
        rz += sec.hipZone * dualGlute * gluteAmp * metrics.skeletalScale * skinBlend;
      }
      // Subtle spinal valley — deeper on toned/athletic builds, softer on heavier builds
      if (cosT < -0.86 && sec.t > 0.54 && sec.t < 0.81 && easeZ < 0.012) {
        const spineAmt = (isF ? 0.0055 : 0.0065) * (0.35 + 0.65 * mDef);
        rz -= spineAmt * (1 - easeZ / 0.012);
      }
    }
  }

  return new THREE.Vector3(
    sinT * (rx + easeX),
    sec.y,
    cosT * (rz + easeZ) + sec.zOff
  );
}

/**
 * Returns leg center X and cross-section radii at height fraction `t` (0.045 to 0.505).
 */
export function getLegSection(t, side, metrics) {
  const H = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';
  const sk = metrics.skeletalScale;
  const r = metrics.radiiScale;

  const hipSec = getTorsoSection(0.495, metrics);
  const topHipX = Math.max(0.072 * sk, hipSec.rx * 0.52);

  const stations = isF
    ? [
        { t: 0.040, cx: 0.082 * sk, rx: 0.030, rz: 0.034, zOff: -0.004 }, // slender ankle
        { t: 0.095, cx: 0.085 * sk, rx: 0.036, rz: 0.040, zOff: -0.006 },
        { t: 0.185, cx: 0.089 * sk, rx: 0.052, rz: 0.056, zOff: -0.010 }, // sculpted calf
        { t: 0.275, cx: 0.091 * sk, rx: 0.046, rz: 0.049, zOff: 0.002 },  // knee
        { t: 0.365, cx: Math.max(0.092 * sk, topHipX * 0.94), rx: 0.072, rz: 0.077, zOff: 0.001 }, // fuller mid thigh
        { t: 0.445, cx: topHipX * 0.98, rx: 0.089, rz: 0.093, zOff: -0.004 }, // upper thigh
        { t: 0.495, cx: topHipX, rx: 0.095, rz: 0.099, zOff: -0.006 }, // hip join
      ]
    : [
        { t: 0.040, cx: 0.102 * sk, rx: 0.039, rz: 0.043, zOff: -0.004 }, // sturdy ankle
        { t: 0.100, cx: 0.102 * sk, rx: 0.046, rz: 0.049, zOff: -0.006 },
        { t: 0.195, cx: 0.103 * sk, rx: 0.064, rz: 0.067, zOff: -0.010 }, // athletic calf
        { t: 0.280, cx: 0.102 * sk, rx: 0.056, rz: 0.059, zOff: 0.003 },  // knee
        { t: 0.370, cx: Math.max(0.102 * sk, topHipX * 0.98), rx: 0.079, rz: 0.083, zOff: 0.002 }, // quad thigh
        { t: 0.450, cx: topHipX * 1.0, rx: 0.088, rz: 0.091, zOff: -0.002 }, // upper thigh
        { t: 0.498, cx: topHipX, rx: 0.091, rz: 0.094, zOff: -0.003 }, // hip join
      ];

  const base = sampleStations(stations, t);
  const thighW = smoothstep(0.24, 0.45, t);
  const calfW = 1 - thighW;
  const radMult = thighW * r.thigh + calfW * (0.45 + 0.55 * r.thigh);

  return {
    y: t * H,
    cx: side * base.cx,
    rx: base.rx * sk * radMult,
    rz: base.rz * sk * radMult,
    zOff: base.zOff * H,
  };
}

/**
 * Returns arm joint positions (shoulder, elbow, wrist, hand) and segment radii.
 */
export function getArmChain(side, metrics) {
  const H = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';
  const sk = metrics.skeletalScale;
  const r = metrics.radiiScale;

  const shSec = getTorsoSection(0.802, metrics);
  const hipSec = getTorsoSection(0.515, metrics);
  const shoulderX = shSec.rx * (isF ? 0.94 : 0.96);

  // Natural athletic A-pose matching reference: arms angle cleanly out from torso so waist & hips read clearly
  const baseAbduct = isF ? 0.14 : 0.165;
  const minClearance = Math.max(shoulderX + baseAbduct * sk, hipSec.rx + 0.11 * sk * r.arm);
  const wristX = minClearance + 0.012 * sk;
  const elbowX = (shoulderX + wristX) * 0.52;

  const shoulderPos = new THREE.Vector3(side * (shoulderX - 0.01 * sk), 0.796 * H, -0.008 * H);
  const elbowPos = new THREE.Vector3(side * elbowX, 0.632 * H, -0.016 * H);
  const wristPos = new THREE.Vector3(side * wristX, 0.484 * H, 0.018 * H);
  // Overlap palm cleanly with wrist so there is never a gap
  const handPos = new THREE.Vector3(side * (wristX + 0.006 * sk), 0.452 * H, 0.024 * H);

  const armR = (isF ? 0.034 : 0.049) * sk * r.arm;
  return {
    shoulderPos,
    elbowPos,
    wristPos,
    handPos,
    upperR: armR * (isF ? 1.12 : 1.24),
    elbowR: armR * 0.88,
    forearmR: armR * (isF ? 0.82 : 0.94),
    wristR: armR * (isF ? 0.58 : 0.66),
  };
}

/**
 * Helper: builds a closed lofted BufferGeometry from an array of rings (Vector3[][]).
 */
export function buildLoftedGeometry(rings, uRepeat = 1, vRepeat = 1, capBottom = false, capTop = false) {
  const ringCount = rings.length;
  const segCount = rings[0].length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < ringCount; i++) {
    const v = (i / (ringCount - 1)) * vRepeat;
    const ring = rings[i];
    for (let j = 0; j <= segCount; j++) {
      const p = ring[j % segCount];
      positions.push(p.x, p.y, p.z);
      const u = (j / segCount) * uRepeat;
      uvs.push(u, v);
    }
  }

  const rowStride = segCount + 1;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < segCount; j++) {
      const a = i * rowStride + j;
      const b = a + 1;
      const c = (i + 1) * rowStride + j;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capBottom) {
    const center = new THREE.Vector3();
    rings[0].forEach((p) => center.add(p));
    center.divideScalar(segCount);
    const cIdx = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < segCount; j++) {
      indices.push(cIdx, j + 1, j);
    }
  }

  if (capTop) {
    const topStart = (ringCount - 1) * rowStride;
    const center = new THREE.Vector3();
    rings[ringCount - 1].forEach((p) => center.add(p));
    center.divideScalar(segCount);
    const cIdx = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 1);
    for (let j = 0; j < segCount; j++) {
      indices.push(cIdx, topStart + j, topStart + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic tapered tube following a 3D CatmullRom curve (for arms & sleeves).
 */
export function buildTaperedTube(points, radiusFn, tubularSegs = 22, radialSegs = 20, capEnds = true) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const rings = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    const center = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const rad = radiusFn(u);
    const ring = [];
    for (let j = 0; j < radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const pt = new THREE.Vector3()
        .copy(center)
        .addScaledVector(N, cos * rad)
        .addScaledVector(B, sin * rad);
      ring.push(pt);
    }
    rings.push(ring);
  }
  return buildLoftedGeometry(rings, 1, 1, capEnds, capEnds);
}

/**
 * Builds an anatomically sculpted lofted head with distinct male (wider squared jaw)
 * vs female (softer tapered oval/heart jaw) proportions and gentle cheek/brow planes.
 */
function buildSculptedHeadGeometry(headRadius, isF) {
  const rows = 26;
  const segs = 32;
  const rings = [];

  for (let i = 0; i <= rows; i++) {
    const v = i / rows; // 0 = chin base, 1 = crown
    const phi = Math.PI * (1 - v); // PI at bottom -> 0 at top
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    // Slight jawline taper below mid-face (stronger taper for female, squarer for male)
    const lowerFactor = v < 0.48 ? (0.48 - v) / 0.48 : 0;
    const jawWidth = isF
      ? 1 - lowerFactor * 0.24
      : 1 - lowerFactor * 0.08 + Math.sin(lowerFactor * Math.PI) * 0.06;
    const chinForward = v > 0.08 && v < 0.30 ? Math.sin(((v - 0.08) / 0.22) * Math.PI) * (isF ? 0.06 : 0.09) : 0;
    const browRidge = !isF && v > 0.54 && v < 0.66 ? Math.sin(((v - 0.54) / 0.12) * Math.PI) * 0.022 : 0;

    const ring = [];
    for (let j = 0; j < segs; j++) {
      const theta = (j / segs) * Math.PI * 2; // 0 = +Z front
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let rx = headRadius * (isF ? 0.81 : 0.86) * sinP * jawWidth;
      let rz = headRadius * (isF ? 0.92 : 0.97) * sinP;
      const y = headRadius * (isF ? 1.13 : 1.16) * cosP;

      // Subtle cheekbone widening around mid-upper face
      if (v > 0.38 && v < 0.62 && cosT > 0.1) {
        const cheek = Math.sin(((v - 0.38) / 0.24) * Math.PI) * Math.pow(Math.sin(theta * 2), 2);
        rx += headRadius * cheek * (isF ? 0.04 : 0.03);
      }

      // Square off male jaw corners slightly
      if (!isF && v > 0.14 && v < 0.38) {
        const jawCorner = Math.sin(((v - 0.14) / 0.24) * Math.PI) * Math.pow(Math.sin(theta * 2), 2);
        rx += headRadius * jawCorner * 0.045;
      }

      const zPush = cosT > 0 ? (chinForward + browRidge) * Math.pow(cosT, 1.5) * headRadius : 0;
      ring.push(new THREE.Vector3(sinT * rx, y, cosT * rz + zPush));
    }
    rings.push(ring);
  }
  return buildLoftedGeometry(rings, 1, 1, true, true);
}

/**
 * Builds the complete parametric 3D human figure (body + sculpted head + hair + shoes + subtle base layer).
 */
export function buildHumanGroup(metrics, skinTone, options = {}) {
  const { isGhost = false, showModestyTop = false } = options;
  const H = metrics.heightCm / 100;
  const isF = metrics.gender === 'female';
  const sk = metrics.skeletalScale;

  const group = new THREE.Group();
  group.name = isGhost ? 'ghost-store-model' : 'user-body-model';

  const mDef = metrics.muscleDef ?? 0.5;
  const softF = metrics.softFactor ?? 0;
  const warmSheen = new THREE.Color(skinTone.hex).lerp(new THREE.Color('#ffdfd0'), 0.45);
  const baseSkinRough = 0.52 + softF * 0.12;
  const skinMat = isGhost
    ? new THREE.MeshStandardMaterial({
        color: '#88929b',
        roughness: 0.65,
        metalness: 0.05,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: skinTone.hex,
        roughness: baseSkinRough,
        metalness: 0.0,
        sheen: 0.22,
        sheenRoughness: 0.72,
        sheenColor: warmSheen,
        clearcoat: 0.04 + mDef * 0.05,
        clearcoatRoughness: 0.78,
      });

  // Torso skin material adds subtle anatomical bump relief scaled continuously by muscleDef
  const torsoSkinMat = isGhost
    ? skinMat
    : new THREE.MeshPhysicalMaterial({
        color: skinTone.hex,
        roughness: baseSkinRough,
        metalness: 0.0,
        sheen: 0.22,
        sheenRoughness: 0.72,
        sheenColor: warmSheen,
        clearcoat: 0.04 + mDef * 0.05,
        clearcoatRoughness: 0.78,
        bumpMap: createTorsoAnatomyBumpMap(metrics.gender),
        bumpScale: mDef * (isF ? 0.0038 : 0.0095),
      });

  const hairSheen = new THREE.Color(skinTone.hair).lerp(new THREE.Color('#8c7a6b'), 0.35);
  const hairMat = isGhost
    ? skinMat
    : new THREE.MeshPhysicalMaterial({
        color: skinTone.hair,
        roughness: 0.56,
        metalness: 0.04,
        sheen: 0.38,
        sheenRoughness: 0.48,
        sheenColor: hairSheen,
      });

  const lipMat = isGhost
    ? skinMat
    : new THREE.MeshStandardMaterial({
        color: skinTone.lip,
        roughness: 0.55,
      });

  const baseUnderMat = isGhost
    ? skinMat
    : new THREE.MeshStandardMaterial({
        color: '#2c2f36',
        roughness: 0.85,
      });

  const shoeMat = isGhost
    ? skinMat
    : new THREE.MeshStandardMaterial({
        color: '#f2efe9',
        roughness: 0.58,
      });

  const soleMat = isGhost
    ? skinMat
    : new THREE.MeshStandardMaterial({
        color: '#d4cdc2',
        roughness: 0.78,
      });

  // 1. TORSO + NECK (higher-res loft 52x56 so muscle relief & soft curves shade smoothly)
  const torsoSegs = 56;
  const torsoRows = 52;
  const torsoRings = [];
  for (let i = 0; i <= torsoRows; i++) {
    const t = 0.445 + (i / torsoRows) * (0.896 - 0.445);
    const sec = getTorsoSection(t, metrics);
    const ring = [];
    for (let j = 0; j < torsoSegs; j++) {
      const theta = (j / torsoSegs) * Math.PI * 2;
      ring.push(evaluateTorsoPoint(sec, theta, metrics, 0, 0));
    }
    torsoRings.push(ring);
  }
  const torsoGeo = buildLoftedGeometry(torsoRings, 1, 1, true, true);
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoSkinMat);
  torsoMesh.castShadow = !isGhost;
  torsoMesh.receiveShadow = !isGhost;
  group.add(torsoMesh);

  // Subtle base modesty layer (visible only if clothing is cropped / removed)
  if (!isGhost) {
    const briefRings = [];
    for (let i = 0; i <= 10; i++) {
      const t = 0.458 + (i / 10) * (0.548 - 0.458);
      const sec = getTorsoSection(t, metrics);
      const ring = [];
      for (let j = 0; j < 36; j++) {
        ring.push(evaluateTorsoPoint(sec, (j / 36) * Math.PI * 2, metrics, 0.0022, 0.0022));
      }
      briefRings.push(ring);
    }
    group.add(new THREE.Mesh(buildLoftedGeometry(briefRings, 1, 1, true, true), baseUnderMat));

    // Minimalist athletic bandeau when viewing bare female base form (never shown under clothes)
    if (showModestyTop && isF) {
      const topRings = [];
      for (let i = 0; i <= 8; i++) {
        const t = 0.686 + (i / 8) * (0.768 - 0.686);
        const sec = getTorsoSection(t, metrics);
        const ring = [];
        for (let j = 0; j < 44; j++) {
          ring.push(evaluateTorsoPoint(sec, (j / 44) * Math.PI * 2, metrics, 0.0032, 0.0032));
        }
        topRings.push(ring);
      }
      group.add(new THREE.Mesh(buildLoftedGeometry(topRings, 1, 1, false, false), baseUnderMat));
    }
  }

  // 2. LEGS (Left & Right continuous lofted geometry with quad/calf definition scaling by muscleDef)
  for (const side of [-1, 1]) {
    const legRows = 34;
    const legSegs = 30;
    const legRings = [];
    for (let i = 0; i <= legRows; i++) {
      const t = 0.042 + (i / legRows) * (0.495 - 0.042);
      const ls = getLegSection(t, side, metrics);
      const quadZone = smoothstep(0.30, 0.37, t) * (1 - smoothstep(0.42, 0.47, t));
      const calfZone = smoothstep(0.12, 0.19, t) * (1 - smoothstep(0.22, 0.27, t));
      const ring = [];
      for (let j = 0; j < legSegs; j++) {
        const theta = (j / legSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        // Defined quad ridge (front) & gastrocnemius calf fullness (back) when lean/athletic; soft when heavier
        const quadBump =
          cosT > 0.25 && quadZone > 0.01
            ? Math.pow(cosT, 1.5) * quadZone * (isF ? 0.004 : 0.010) * mDef * sk
            : 0;
        const calfBump =
          cosT < -0.25 && calfZone > 0.01
            ? Math.pow(-cosT, 1.3) * calfZone * (isF ? 0.005 : 0.011) * mDef * sk
            : 0;
        ring.push(
          new THREE.Vector3(
            ls.cx + sinT * (ls.rx + quadBump * 0.4),
            ls.y,
            ls.zOff + cosT * (ls.rz + quadBump + calfBump)
          )
        );
      }
      legRings.push(ring);
    }
    const legMesh = new THREE.Mesh(buildLoftedGeometry(legRings, 1, 1, true, true), skinMat);
    legMesh.castShadow = !isGhost;
    legMesh.receiveShadow = !isGhost;
    group.add(legMesh);

    // Stylish minimalist studio sneakers grounded cleanly at y = 0 (slimmer on female, sturdier on male)
    const footX = getLegSection(0.042, side, metrics).cx;
    const footScale = isF ? 0.94 : 1.08;
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(footX, 0, 0.036 * sk * footScale);

    const soleGeo = new THREE.CapsuleGeometry(0.042 * sk * footScale, 0.13 * sk * footScale, 6, 14);
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.06, isF ? 0.40 : 0.46, 1.0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.y = 0.017 * sk * footScale;
    sole.castShadow = !isGhost;
    sole.receiveShadow = !isGhost;
    shoeGroup.add(sole);

    const upperGeo = new THREE.CapsuleGeometry(0.039 * sk * footScale, 0.115 * sk * footScale, 8, 16);
    upperGeo.rotateX(Math.PI / 2);
    upperGeo.scale(0.96, 0.66, 0.96);
    const upper = new THREE.Mesh(upperGeo, shoeMat);
    upper.position.set(0, 0.040 * sk * footScale, -0.008 * sk * footScale);
    upper.castShadow = !isGhost;
    shoeGroup.add(upper);

    // Ankle cuff
    const cuffGeo = new THREE.CylinderGeometry(0.037 * sk * footScale, 0.040 * sk * footScale, 0.042 * sk * footScale, 16);
    const cuff = new THREE.Mesh(cuffGeo, shoeMat);
    cuff.position.set(0, 0.058 * sk * footScale, -0.036 * sk * footScale);
    shoeGroup.add(cuff);

    group.add(shoeGroup);
  }

  // 3. ARMS + DELTOID CAPS + ANATOMICAL HANDS WITH THUMB
  for (const side of [-1, 1]) {
    const chain = getArmChain(side, metrics);

    // Shoulder deltoid cap blends smoothly into upper torso (broader on male)
    const delt = new THREE.Mesh(new THREE.SphereGeometry(chain.upperR * (isF ? 1.12 : 1.24), 22, 18), skinMat);
    delt.position.set(
      chain.shoulderPos.x - side * (isF ? 0.008 : 0.004) * sk,
      chain.shoulderPos.y - 0.005 * sk,
      chain.shoulderPos.z
    );
    delt.scale.set(isF ? 1.08 : 1.18, isF ? 1.02 : 1.08, 1.02);
    delt.castShadow = !isGhost;
    group.add(delt);

    // Anatomical bicep & forearm curves (pronounced when lean/athletic, softer when heavier)
    const armGeo = buildTaperedTube(
      [chain.shoulderPos, chain.elbowPos, chain.wristPos],
      (u) => {
        if (u < 0.45) {
          const f = u / 0.45;
          const bicepBump = Math.sin(f * Math.PI) * (isF ? 0.0025 : 0.009) * mDef * sk;
          const softArm = Math.sin(f * Math.PI) * (isF ? 0.004 : 0.006) * softF * sk;
          return chain.upperR + (chain.elbowR - chain.upperR) * f + bicepBump + softArm;
        }
        const f = (u - 0.45) / 0.55;
        const forearmBump = Math.sin(Math.pow(f, 0.7) * Math.PI) * (isF ? 0.002 : 0.0075) * mDef * sk;
        return chain.elbowR * 0.98 + (chain.wristR - chain.elbowR * 0.98) * f + forearmBump;
      },
      26,
      22,
      true
    );
    const armMesh = new THREE.Mesh(armGeo, skinMat);
    armMesh.castShadow = !isGhost;
    armMesh.receiveShadow = !isGhost;
    group.add(armMesh);

    // Wrist bridge sphere keeps arm-to-hand continuous from every angle
    const wristCap = new THREE.Mesh(new THREE.SphereGeometry(chain.wristR * 0.96, 12, 10), skinMat);
    wristCap.position.copy(chain.wristPos);
    group.add(wristCap);

    // Sculpted palm + subtle inner thumb silhouette
    const handGroup = new THREE.Group();
    handGroup.position.copy(chain.handPos);
    handGroup.rotation.z = side * -0.06;
    handGroup.rotation.x = 0.06;

    const palmGeo = new THREE.CapsuleGeometry(chain.wristR * 0.88, chain.wristR * 1.45, 6, 12);
    palmGeo.scale(0.62, 1.0, 1.12);
    const palmMesh = new THREE.Mesh(palmGeo, skinMat);
    palmMesh.castShadow = !isGhost;
    handGroup.add(palmMesh);

    const thumbGeo = new THREE.CapsuleGeometry(chain.wristR * 0.28, chain.wristR * 0.85, 4, 8);
    const thumbMesh = new THREE.Mesh(thumbGeo, skinMat);
    thumbMesh.position.set(-side * chain.wristR * 0.34, chain.wristR * 0.32, chain.wristR * 0.62);
    thumbMesh.rotation.x = 0.45;
    thumbMesh.rotation.z = side * 0.35;
    handGroup.add(thumbMesh);

    group.add(handGroup);
  }

  // 4. SCULPTED HEAD, JAWLINE & DISTINCT HAIR
  const headRadius = (isF ? 0.090 : 0.098) * Math.pow(H / 1.68, 0.72);
  const headY = 0.938 * H;
  const headZ = 0.012 * H;

  const headGeo = buildSculptedHeadGeometry(headRadius, isF);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.set(0, headY, headZ);
  headMesh.castShadow = !isGhost;
  group.add(headMesh);

  if (!isGhost) {
    // Minimal ears fitted to head width
    const earOffsetX = headRadius * (isF ? 0.81 : 0.86);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(headRadius * 0.18, 12, 10), skinMat);
      ear.scale.set(0.42, 1.24, 0.76);
      ear.position.set(side * earOffsetX, headY - headRadius * 0.04, headZ - headRadius * 0.07);
      group.add(ear);
    }

    // Refined sleek editorial mannequin face (sculpted nose bridge & soft lips)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(headRadius * 0.105, headRadius * 0.29, 10), skinMat);
    nose.position.set(0, headY - headRadius * 0.04, headZ + headRadius * (isF ? 0.90 : 0.95));
    nose.rotation.x = Math.PI * 0.17;
    group.add(nose);

    const lipGeo = new THREE.CapsuleGeometry(headRadius * 0.036, headRadius * (isF ? 0.15 : 0.165), 4, 8);
    lipGeo.rotateZ(Math.PI / 2);
    const lips = new THREE.Mesh(lipGeo, lipMat);
    lips.position.set(0, headY - headRadius * 0.39, headZ + headRadius * (isF ? 0.80 : 0.85));
    group.add(lips);

    // Full clean hair cap matching sculpted head aspect ratio (zero forehead skin cutout/clipping)
    const hairCap = new THREE.SphereGeometry(headRadius * 1.075, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hairCap.scale(isF ? 0.85 : 0.90, isF ? 1.15 : 1.18, isF ? 0.95 : 1.01);
    const hairMesh = new THREE.Mesh(hairCap, hairMat);
    hairMesh.position.set(0, headY + headRadius * 0.05, headZ - headRadius * 0.03);
    hairMesh.rotation.x = -0.20;
    hairMesh.castShadow = true;
    group.add(hairMesh);

    if (isF) {
      // Smooth sculpted shoulder-grazing drape & low chignon bun
      const backHair = new THREE.SphereGeometry(headRadius * 0.90, 24, 18);
      backHair.scale(0.89, 1.32, 0.72);
      const backMesh = new THREE.Mesh(backHair, hairMat);
      backMesh.position.set(0, headY - headRadius * 0.34, headZ - headRadius * 0.44);
      backMesh.castShadow = true;
      group.add(backMesh);

      for (const side of [-1, 1]) {
        const strand = new THREE.Mesh(
          new THREE.CapsuleGeometry(headRadius * 0.17, headRadius * 0.68, 6, 10),
          hairMat
        );
        strand.scale.set(0.58, 1.0, 0.92);
        strand.position.set(side * headRadius * 0.79, headY - headRadius * 0.18, headZ - headRadius * 0.16);
        strand.rotation.z = side * 0.08;
        group.add(strand);
      }

      const bun = new THREE.Mesh(new THREE.SphereGeometry(headRadius * 0.40, 18, 14), hairMat);
      bun.position.set(0, headY - headRadius * 0.72, headZ - headRadius * 0.76);
      bun.castShadow = true;
      group.add(bun);
    } else {
      // Clean modern short-crop male hairstyle blended closely to crown
      const topWave = new THREE.SphereGeometry(headRadius * 0.82, 22, 16);
      topWave.scale(0.96, 0.28, 0.92);
      const topMesh = new THREE.Mesh(topWave, hairMat);
      topMesh.position.set(0, headY + headRadius * 0.93, headZ + headRadius * 0.04);
      topMesh.rotation.x = 0.08;
      topMesh.castShadow = true;
      group.add(topMesh);

      const backFade = new THREE.SphereGeometry(headRadius * 0.88, 18, 14);
      backFade.scale(0.95, 0.86, 0.68);
      const backMesh = new THREE.Mesh(backFade, hairMat);
      backMesh.position.set(0, headY + headRadius * 0.02, headZ - headRadius * 0.42);
      group.add(backMesh);
    }
  }

  return group;
}
