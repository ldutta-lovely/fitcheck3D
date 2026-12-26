import * as THREE from 'three';

const cache = new Map();
const bumpCache = new Map();
const customImageCache = new Map();
const MAX_CUSTOM_CACHE = 8;

function getOrLoadCustomTexture(customImage) {
  if (customImageCache.has(customImage)) {
    const existing = customImageCache.get(customImage);
    // Refresh insertion order
    customImageCache.delete(customImage);
    customImageCache.set(customImage, existing);
    return existing;
  }
  const tex = new THREE.TextureLoader().load(customImage);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  customImageCache.set(customImage, tex);
  if (customImageCache.size > MAX_CUSTOM_CACHE) {
    const oldestKey = customImageCache.keys().next().value;
    const oldestTex = customImageCache.get(oldestKey);
    oldestTex?.dispose?.();
    customImageCache.delete(oldestKey);
  }
  return tex;
}

/**
 * Creates a procedural grayscale bump texture matching each fabric weave
 * so garments catch grazing studio light naturally instead of looking flat.
 */
export function createFabricBumpTexture(pattern = 'cotton', repeatX = 2, repeatY = 2) {
  const key = `${pattern}|${repeatX}|${repeatY}`;
  if (bumpCache.has(key)) return bumpCache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'denim') {
    ctx.lineWidth = 2;
    for (let i = -size; i < size * 2; i += 4) {
      ctx.strokeStyle = i % 8 === 0 ? '#a8a8a8' : '#585858';
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
  } else if (pattern === 'linen') {
    for (let i = 0; i < 480; i++) {
      const x = (i * 73) % size;
      const y = (i * 41) % size;
      const w = 10 + (i % 18);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(200,200,200,0.42)' : 'rgba(60,60,60,0.38)';
      ctx.fillRect(x, y, w, 1.5);
      ctx.fillRect(y, x, 1.5, w);
    }
  } else {
    // Fine jersey knit micro-relief for cotton, prints, stripes, checks
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(180,180,180,0.35)' : 'rgba(85,85,85,0.3)';
      ctx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = 'rgba(165,165,165,0.2)';
      ctx.fillRect(x, 0, 1, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  bumpCache.set(key, tex);
  return tex;
}

const anatomyBumpCache = new Map();

/**
 * Generates a subtle procedural torso anatomical bump map (clavicles, sternum, pectorals,
 * linea alba, abs, obliques, spine groove). UV u=0/1 is front center (+Z), u=0.5 is back (-Z).
 * The material scales `bumpScale` continuously by `metrics.muscleDef` so muscle lines
 * smoothly disappear as weight increases.
 */
export function createTorsoAnatomyBumpMap(gender = 'female') {
  if (anatomyBumpCache.has(gender)) return anatomyBumpCache.get(gender);

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Neutral mid-gray base (no bump)
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);

  const isF = gender === 'female';
  // Helper to draw soft radial lobe (bright = raised muscle, dark = crease) across seamless X wrap
  const drawLobe = (u, v, rx, ry, val, alpha = 1) => {
    const cy = (1 - v) * h; // v=1 top -> canvas y=0
    for (const off of [-1, 0, 1]) {
      const cx = (u + off) * w;
      if (cx + rx * w < 0 || cx - rx * w > w) continue;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx * w, ry * h);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, `rgba(${val},${val},${val},${alpha})`);
      grad.addColorStop(1, `rgba(${val},${val},${val},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  if (isF) {
    // Subtle clavicles
    drawLobe(0.06, 0.785, 0.055, 0.018, 205, 0.65);
    drawLobe(0.94, 0.785, 0.055, 0.018, 205, 0.65);
    // Soft sternum valley
    drawLobe(0.0, 0.64, 0.016, 0.14, 72, 0.55);
    // Subtle toned vertical waist lines (linea alba & soft obliques)
    drawLobe(0.0, 0.42, 0.012, 0.14, 88, 0.48);
    drawLobe(0.075, 0.41, 0.022, 0.12, 92, 0.42);
    drawLobe(0.925, 0.41, 0.022, 0.12, 92, 0.42);
    // Soft belly button dimple
    drawLobe(0.0, 0.315, 0.012, 0.018, 45, 0.7);
    // Subtle lower back spine valley
    drawLobe(0.5, 0.55, 0.016, 0.24, 66, 0.55);
    // Soft shoulder blade planes
    drawLobe(0.43, 0.68, 0.04, 0.075, 165, 0.32);
    drawLobe(0.57, 0.68, 0.04, 0.075, 165, 0.32);
  } else {
    // Clavicles
    drawLobe(0.07, 0.795, 0.065, 0.02, 220, 0.75);
    drawLobe(0.93, 0.795, 0.065, 0.02, 220, 0.75);
    // Sternum crease & defined pectoral shelves
    drawLobe(0.0, 0.655, 0.016, 0.095, 42, 0.85);
    drawLobe(0.095, 0.665, 0.075, 0.065, 228, 0.82);
    drawLobe(0.905, 0.665, 0.075, 0.065, 228, 0.82);
    // Lower pectoral under-shadow
    drawLobe(0.095, 0.59, 0.068, 0.02, 36, 0.78);
    drawLobe(0.905, 0.59, 0.068, 0.02, 36, 0.78);
    // Center linea alba + rectus abdominis (3-tier 6-pack blocks)
    drawLobe(0.0, 0.44, 0.012, 0.16, 48, 0.78);
    for (const rowV of [0.51, 0.435, 0.355]) {
      drawLobe(0.036, rowV, 0.03, 0.034, 212, 0.72);
      drawLobe(0.964, rowV, 0.03, 0.034, 212, 0.72);
      drawLobe(0.036, rowV - 0.035, 0.03, 0.012, 62, 0.55);
      drawLobe(0.964, rowV - 0.035, 0.03, 0.012, 62, 0.55);
    }
    // Oblique/V-cut lines
    drawLobe(0.088, 0.40, 0.02, 0.11, 58, 0.55);
    drawLobe(0.912, 0.40, 0.02, 0.11, 58, 0.55);
    // Navel dimple
    drawLobe(0.0, 0.315, 0.011, 0.016, 40, 0.75);
    // Spine groove + upper back trapezius / scapulae
    drawLobe(0.5, 0.56, 0.018, 0.25, 42, 0.75);
    drawLobe(0.42, 0.67, 0.055, 0.095, 200, 0.6);
    drawLobe(0.58, 0.67, 0.055, 0.095, 200, 0.6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  anatomyBumpCache.set(gender, tex);
  return tex;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function shiftColor({ r, g, b }, delta) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v + delta)));
  return `rgb(${c(r)}, ${c(g)}, ${c(b)})`;
}

function getLuminance({ r, g, b }) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Creates a crisp procedural canvas texture for 3D garments so fabrics look rich and tactile
 * rather than flat plastic.
 */
export function createFabricTexture({ color = '#4b6e8c', pattern = 'cotton', customImage = null, repeatX = 2, repeatY = 2 }) {
  if (customImage) {
    return getOrLoadCustomTexture(customImage);
  }

  const key = `${color}|${pattern}|${repeatX}|${repeatY}`;
  if (cache.has(key)) return cache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const rgb = hexToRgb(color);
  const lum = getLuminance(rgb);
  const contrastSign = lum > 130 ? -1 : 1;

  // Base fill
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'cotton' || pattern === 'graphic') {
    // Subtle jersey knit micro-grain
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = shiftColor(rgb, contrastSign * (y % 8 === 0 ? 5 : -3));
      ctx.globalAlpha = 0.22;
      ctx.fillRect(0, y, size, 1.5);
    }
    ctx.globalAlpha = 0.12;
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = shiftColor(rgb, contrastSign * 8);
      ctx.fillRect(x, 0, 1, size);
    }
    ctx.globalAlpha = 1;
    if (pattern === 'graphic') {
      // Minimal editorial line motif
      ctx.strokeStyle = lum > 140 ? 'rgba(26,25,23,0.45)' : 'rgba(248,245,239,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(86, 86, 84, 84);
      ctx.beginPath();
      ctx.arc(128, 128, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STUDIO', 128, 192);
    }
  } else if (pattern === 'linen') {
    // Slub linen cross-weave
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % size;
      const y = (i * 41) % size;
      const w = 10 + (i % 18);
      ctx.fillStyle = shiftColor(rgb, contrastSign * (i % 2 === 0 ? 14 : -10));
      ctx.globalAlpha = 0.18;
      ctx.fillRect(x, y, w, 1.5);
      ctx.fillRect(y, x, 1.5, w);
    }
    ctx.globalAlpha = 1;
  } else if (pattern === 'denim') {
    // Diagonal twill weave
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.5;
    for (let i = -size; i < size * 2; i += 4) {
      ctx.strokeStyle = shiftColor(rgb, i % 8 === 0 ? 22 : -18);
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const x = (i * 97) % size;
      const y = (i * 53) % size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 1);
    }
    ctx.globalAlpha = 1;
  } else if (pattern === 'stripes') {
    ctx.fillStyle = lum > 130 ? 'rgba(30,28,25,0.22)' : 'rgba(248,245,238,0.28)';
    for (let x = 0; x < size; x += 32) {
      ctx.fillRect(x, 0, 8, size);
      ctx.fillRect(x + 12, 0, 2, size);
    }
  } else if (pattern === 'checks') {
    ctx.fillStyle = lum > 130 ? 'rgba(28,25,23,0.16)' : 'rgba(250,247,240,0.18)';
    for (let i = 0; i < size; i += 64) {
      ctx.fillRect(i, 0, 14, size);
      ctx.fillRect(0, i, size, 14);
    }
    ctx.fillStyle = lum > 130 ? 'rgba(196,85,49,0.22)' : 'rgba(218,179,112,0.24)';
    for (let i = 32; i < size; i += 64) {
      ctx.fillRect(i, 0, 3, size);
      ctx.fillRect(0, i, size, 3);
    }
  } else if (pattern === 'blockprint') {
    // Handcrafted Indian Jaipuri-inspired diamond/motif block print
    const ink = lum > 130 ? 'rgba(42,32,24,0.42)' : 'rgba(248,240,224,0.48)';
    const accent = lum > 130 ? 'rgba(196,85,49,0.34)' : 'rgba(222,184,114,0.38)';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * 64 + (row % 2 === 0 ? 32 : 0);
        const cy = row * 64 + 32;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 18);
        ctx.lineTo(cx + 12, cy);
        ctx.lineTo(cx, cy + 18);
        ctx.lineTo(cx - 12, cy);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(cx, cy - 9, 2, 0, Math.PI * 2);
        ctx.arc(cx, cy + 9, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'floral') {
    const petal = lum > 130 ? 'rgba(255,250,246,0.68)' : 'rgba(247,232,226,0.52)';
    const leaf = lum > 130 ? 'rgba(65,98,74,0.38)' : 'rgba(130,174,142,0.42)';
    const center = lum > 130 ? 'rgba(198,136,52,0.72)' : 'rgba(235,194,108,0.72)';
    const spots = [
      [42, 46], [134, 34], [216, 62], [86, 126], [182, 118],
      [34, 198], [122, 208], [214, 194], [158, 166], [68, 86],
    ];
    for (const [cx, cy] of spots) {
      // leaves
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.ellipse(cx + 11, cy + 7, 8, 3.5, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 10, cy + 6, 7, 3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      // petals
      ctx.fillStyle = petal;
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * 6.5, cy + Math.sin(ang) * 6.5, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = center;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(pattern === 'graphic' ? 1 : repeatX, pattern === 'graphic' ? 1 : repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  cache.set(key, tex);
  return tex;
}
