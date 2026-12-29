import { validateStandardHttpUrl } from '../src/utils/validators.js';

export const BODY_BANDS = ['slender', 'balanced', 'curvy', 'plus'];

const BASE_STUDIO_SPECS = [
  {
    gender: 'female',
    bodyBand: 'slender',
    label: 'Female Studio — Slender',
    bmiRange: { min: 17.5, max: 19.9 },
    heightCm: 166,
    measurements: { chestCm: 82, waistCm: 64, hipCm: 89, shoulderCm: 37 },
  },
  {
    gender: 'female',
    bodyBand: 'balanced',
    label: 'Female Studio — Balanced',
    bmiRange: { min: 20.0, max: 24.9 },
    heightCm: 164,
    measurements: { chestCm: 90, waistCm: 74, hipCm: 97, shoulderCm: 39 },
  },
  {
    gender: 'female',
    bodyBand: 'curvy',
    label: 'Female Studio — Curvy',
    bmiRange: { min: 25.0, max: 29.9 },
    heightCm: 163,
    measurements: { chestCm: 100, waistCm: 84, hipCm: 109, shoulderCm: 41 },
  },
  {
    gender: 'female',
    bodyBand: 'plus',
    label: 'Female Studio — Plus',
    bmiRange: { min: 30.0, max: 38.0 },
    heightCm: 162,
    measurements: { chestCm: 114, waistCm: 99, hipCm: 123, shoulderCm: 44 },
  },
  {
    gender: 'male',
    bodyBand: 'slender',
    label: 'Male Studio — Slender',
    bmiRange: { min: 17.5, max: 19.9 },
    heightCm: 176,
    measurements: { chestCm: 91, waistCm: 74, hipCm: 90, shoulderCm: 42 },
  },
  {
    gender: 'male',
    bodyBand: 'balanced',
    label: 'Male Studio — Balanced',
    bmiRange: { min: 20.0, max: 24.9 },
    heightCm: 176,
    measurements: { chestCm: 100, waistCm: 84, hipCm: 98, shoulderCm: 45 },
  },
  {
    gender: 'male',
    bodyBand: 'curvy',
    label: 'Male Studio — Athletic / Broad',
    bmiRange: { min: 25.0, max: 29.9 },
    heightCm: 177,
    measurements: { chestCm: 110, waistCm: 94, hipCm: 106, shoulderCm: 48 },
  },
  {
    gender: 'male',
    bodyBand: 'plus',
    label: 'Male Studio — Plus',
    bmiRange: { min: 30.0, max: 38.0 },
    heightCm: 175,
    measurements: { chestCm: 122, waistCm: 108, hipCm: 118, shoulderCm: 51 },
  },
];

export const BODY_REFERENCES = BASE_STUDIO_SPECS.map((spec) => ({
  id: `${spec.gender}-${spec.bodyBand}`,
  gender: spec.gender,
  bodyBand: spec.bodyBand,
  label: spec.label,
  bmiRange: spec.bmiRange,
  heightCm: spec.heightCm,
  measurements: spec.measurements,
  pose: 'front-neutral-a-pose',
  lighting: 'neutral-studio-softbox',
  previewUrl: `/api/tryon/references/${spec.gender}/${spec.bodyBand}/preview`,
  cdnFilename: `${spec.gender}-${spec.bodyBand}.png`,
}));

function buildCdnUrl(cdnFilename, referenceBaseUrl) {
  if (!referenceBaseUrl || typeof referenceBaseUrl !== 'string') return null;
  const trimmed = referenceBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const check = validateStandardHttpUrl(trimmed);
  if (!check.ok) return null;
  const parsed = new URL(check.url);
  if (parsed.search || parsed.hash) return null;
  return `${trimmed}/${cdnFilename}`;
}

/**
 * Resolves a single clean studio body reference for (gender, bodyBand).
 */
export function getBodyReference({ gender, bodyBand, referenceBaseUrl = '' } = {}) {
  const g = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
  const b = typeof bodyBand === 'string' ? bodyBand.trim().toLowerCase() : '';
  const base = BODY_REFERENCES.find((r) => r.gender === g && r.bodyBand === b);
  if (!base) return null;
  const cdnUrl = buildCdnUrl(base.cdnFilename, referenceBaseUrl);
  return {
    ...base,
    cdnUrl,
    modelImageUrl: cdnUrl || base.previewUrl,
  };
}

/**
 * Lists studio body references, optionally filtered by gender and/or bodyBand.
 */
export function listBodyReferences({ gender, bodyBand, referenceBaseUrl = '' } = {}) {
  const g = typeof gender === 'string' && gender.trim() ? gender.trim().toLowerCase() : null;
  const b = typeof bodyBand === 'string' && bodyBand.trim() ? bodyBand.trim().toLowerCase() : null;
  return BODY_REFERENCES.filter((r) => (!g || r.gender === g) && (!b || r.bodyBand === b)).map((r) => {
    const cdnUrl = buildCdnUrl(r.cdnFilename, referenceBaseUrl);
    return {
      ...r,
      cdnUrl,
      modelImageUrl: cdnUrl || r.previewUrl,
    };
  });
}

/**
 * Renders a deterministic neutral studio silhouette SVG for a verified (gender, bodyBand) reference.
 */
export function renderStudioReferenceSvg({ gender, bodyBand }) {
  const ref = getBodyReference({ gender, bodyBand });
  if (!ref) return null;

  const scaleMap = {
    slender: { shoulder: 0.86, waist: 0.82, hip: 0.86 },
    balanced: { shoulder: 1.0, waist: 1.0, hip: 1.0 },
    curvy: { shoulder: 1.08, waist: 1.14, hip: 1.2 },
    plus: { shoulder: 1.2, waist: 1.34, hip: 1.36 },
  };
  const s = scaleMap[ref.bodyBand];
  const isFemale = ref.gender === 'female';
  const cx = 200;
  const shoulderHalf = Math.round((isFemale ? 46 : 56) * s.shoulder);
  const waistHalf = Math.round((isFemale ? 31 : 40) * s.waist);
  const hipHalf = Math.round((isFemale ? 48 : 44) * s.hip);

  const torsoPath = [
    `M ${cx - shoulderHalf} 126`,
    `Q ${cx} 114 ${cx + shoulderHalf} 126`,
    `L ${cx + shoulderHalf + 18} 252`,
    `L ${cx + shoulderHalf + 5} 256`,
    `L ${cx + waistHalf + 4} 176`,
    `L ${cx + waistHalf} 230`,
    `Q ${cx + hipHalf + 4} 266 ${cx + hipHalf} 298`,
    `L ${cx + Math.round(hipHalf * 0.72)} 452`,
    `L ${cx + 8} 452`,
    `L ${cx + 4} 324`,
    `L ${cx - 4} 324`,
    `L ${cx - 8} 452`,
    `L ${cx - Math.round(hipHalf * 0.72)} 452`,
    `L ${cx - hipHalf} 298`,
    `Q ${cx - hipHalf - 4} 266 ${cx - waistHalf} 230`,
    `L ${cx - waistHalf - 4} 176`,
    `L ${cx - shoulderHalf - 5} 256`,
    `L ${cx - shoulderHalf - 18} 252`,
    'Z',
  ].join(' ');

  const { chestCm, waistCm, hipCm } = ref.measurements;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 540" width="400" height="540">
  <defs>
    <radialGradient id="studioSpot" cx="50%" cy="38%" r="65%">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="65%" stop-color="#e2e8f0"/>
      <stop offset="100%" stop-color="#cbd5e1"/>
    </radialGradient>
    <linearGradient id="suitGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#475569"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="400" height="540" fill="url(#studioSpot)"/>
  <ellipse cx="200" cy="466" rx="${hipHalf + 34}" ry="14" fill="#94a3b8" opacity="0.4"/>
  <line x1="34" y1="126" x2="366" y2="126" stroke="#cbd5e1" stroke-dasharray="4 4"/>
  <line x1="34" y1="226" x2="366" y2="226" stroke="#cbd5e1" stroke-dasharray="4 4"/>
  <line x1="34" y1="292" x2="366" y2="292" stroke="#cbd5e1" stroke-dasharray="4 4"/>
  <circle cx="200" cy="76" r="24" fill="#334155"/>
  <rect x="190" y="96" width="20" height="26" rx="6" fill="#334155"/>
  <path d="${torsoPath}" fill="url(#suitGrad)" stroke="#0f172a" stroke-width="2"/>
  <rect x="20" y="16" width="360" height="36" rx="8" fill="#0f172a" opacity="0.86"/>
  <text x="200" y="39" fill="#f8fafc" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle">
    FITCHECK 3D STUDIO REF • ${ref.gender.toUpperCase()} / ${ref.bodyBand.toUpperCase()}
  </text>
  <rect x="24" y="484" width="352" height="40" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
  <text x="200" y="509" fill="#1e293b" font-family="Arial, sans-serif" font-size="12" text-anchor="middle">
    H ${ref.heightCm}cm • C ${chestCm} / W ${waistCm} / H ${hipCm}cm • BMI ${ref.bmiRange.min}-${ref.bmiRange.max}
  </text>
</svg>`;
}
