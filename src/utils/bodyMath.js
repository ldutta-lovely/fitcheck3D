import { BODY_SHAPES } from '../types/schema';

export function cmToFeetInches(cm) {
  const totalInches = Math.round(cm / 2.54);
  const ft = Math.floor(totalInches / 12);
  const inch = totalInches % 12;
  return { ft, inch, label: `${ft}'${inch}"` };
}

export function feetInchesToCm(ft, inch) {
  return Math.round((ft * 12 + inch) * 2.54);
}

export function kgToLbs(kg) {
  return Math.round(kg * 2.20462);
}

export function computeBMI(heightCm, weightKg) {
  if (
    !Number.isFinite(heightCm) ||
    !Number.isFinite(weightKg) ||
    heightCm <= 0 ||
    weightKg <= 0
  ) {
    throw new RangeError(
      'Height and weight must be positive finite numbers.'
    );
  }

  const hM = heightCm / 100;
  const bmi = weightKg / (hM * hM);
  return Number(bmi.toFixed(1));
}

export function getBMIBand(bmi) {
  // Neutral, non-judgmental, appearance-oriented phrasing
  if (bmi < 18.5) {
    return {
      key: 'slender',
      label: 'Slender Build',
      range: '< 18.5',
      note: 'Lighter, streamlined frame — structured shoulders & relaxed drapes add balanced volume.',
      color: '#5a7a9a',
      markerPct: Math.max(3, ((bmi - 14) / 26) * 100),
    };
  }
  if (bmi < 25) {
    return {
      key: 'regular',
      label: 'Balanced Build',
      range: '18.5 – 24.9',
      note: 'Medium frame — most standard size charts match closely; pick fit preference for drape.',
      color: '#4a6b5b',
      markerPct: ((bmi - 14) / 26) * 100,
    };
  }
  if (bmi < 30) {
    return {
      key: 'medium_full',
      label: 'Solid / Curvy Build',
      range: '25.0 – 29.9',
      note: 'Fuller silhouette — check garment chest/hip ease so fabrics hang smoothly without pulling.',
      color: '#b87635',
      markerPct: ((bmi - 14) / 26) * 100,
    };
  }
  return {
    key: 'plus',
    label: 'Plus / Broad Build',
    range: '30.0+',
    note: 'Generous frame — breathable weaves, vertical lines, and accurate chest/waist sizing shine best.',
    color: '#c45531',
    markerPct: Math.min(97, ((bmi - 14) / 26) * 100),
  };
}

export function getShapeFactors(gender, shapeId) {
  const list = BODY_SHAPES[gender] || BODY_SHAPES.female;
  return list.find((s) => s.id === shapeId) || list[1];
}

/**
 * Estimates anthropometric measurements (cm) and 3D radial multipliers
 * from gender, height, weight, and body shape modifier.
 */
export function computeBodyMetrics({ gender, heightCm, weightKg, shape, customMeasurements = null }) {
  const bmi = computeBMI(heightCm, weightKg);
  const bmiBand = getBMIBand(bmi);
  const sf = getShapeFactors(gender, shape);

  // Relative volume factor normalized to a healthy reference BMI (22 for F, 22.8 for M)
  const refBmi = gender === 'female' ? 21.8 : 22.8;
  // Soft mass scaling so volume scales realistically with sqrt(bmi/refBmi)
  const massScale = Math.pow(Math.max(0.66, Math.min(1.85, bmi / refBmi)), 0.56);
  // Separate circumference estimates from the
  // bounded visual deformation scale.
  const measurementMassScale = Math.pow(
    Math.max(0.66, bmi / refBmi),
    0.56
  );

  const heightScale = heightCm / (gender === 'female' ? 162 : 173);

  // Base circumferences in cm at ref height & ref BMI
  const isF = gender === 'female';
  const baseChest = isF ? 87 : 95;
  const baseWaist = isF ? 70 : 81;
  const baseHip = isF ? 94 : 95;
  const baseShoulder = isF ? 38.5 : 44.5;

  // Height subtly increases skeletal frame width too
  const skeletalScale = 0.65 + 0.35 * heightScale;

  const autoChestCm = Math.round(baseChest * (0.28 + 0.72 * measurementMassScale) * skeletalScale * sf.chest);
  const autoWaistCm = Math.round(baseWaist * (0.18 + 0.82 * Math.pow(measurementMassScale, isF ? 1.15 : 1.24)) * skeletalScale * sf.waist);
  const autoHipCm = Math.round(baseHip * (0.28 + 0.72 * Math.pow(measurementMassScale, isF ? 1.1 : 1.0)) * skeletalScale * sf.hip);
  const shoulderCm = Math.round(baseShoulder * (0.62 + 0.38 * massScale) * heightScale * sf.shoulder);
  const inseamCm = Math.round(heightCm * (isF ? 0.455 : 0.46));

  // Optional user-entered measurement overrides (clamped to realistic adult bounds)
  const clampCm = (val, min, max) => Math.max(min, Math.min(max, Math.round(val)));
  const hasChestOverride = Number.isFinite(customMeasurements?.chest) && customMeasurements.chest > 0;
  const hasWaistOverride = Number.isFinite(customMeasurements?.waist) && customMeasurements.waist > 0;
  const hasHipOverride = Number.isFinite(customMeasurements?.hip) && customMeasurements.hip > 0;

  const chestCm = hasChestOverride ? clampCm(customMeasurements.chest, 66, 150) : autoChestCm;
  const waistCm = hasWaistOverride ? clampCm(customMeasurements.waist, 50, 145) : autoWaistCm;
  const hipCm = hasHipOverride ? clampCm(customMeasurements.hip, 72, 160) : autoHipCm;

  const chestRatio = hasChestOverride ? Math.max(0.75, Math.min(1.4, chestCm / Math.max(1, autoChestCm))) : 1;
  const waistRatio = hasWaistOverride ? Math.max(0.72, Math.min(1.45, waistCm / Math.max(1, autoWaistCm))) : 1;
  const hipRatio = hasHipOverride ? Math.max(0.75, Math.min(1.4, hipCm / Math.max(1, autoHipCm))) : 1;

  // Scale factors fed into 3D lofted geometry
  const waistMass = Math.pow(massScale, isF ? 1.18 : 1.28);
  const hipMass = Math.pow(massScale, isF ? 1.12 : 1.04);
  const chestMass = Math.pow(massScale, isF ? 1.06 : 1.08);
  const limbMass = Math.pow(massScale, 1.02);

  // Smooth anatomical factors derived from BMI & shape:
  // - muscleDef: 1.0 when lean/athletic, melts smoothly toward 0.0 as BMI rises into softer/heavier builds
  // - skinnyFactor: 1.0 at very low BMI (<17.5), 0.0 above 21.5
  // - softFactor: 0.0 at <=22.5, smoothly rises toward 1.0 at 34+
  const smooth01 = (x) => {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  };
  const skinnyFactor = smooth01((21.5 - bmi) / 5.0);
  const softFactor = smooth01((bmi - 22.5) / 10.5);
  const shapeMuscleBias =
    shape === 'athletic' ? 0.24 : shape === 'broad' ? 0.08 : shape === 'slim' ? -0.08 : shape === 'apple' ? -0.22 : 0;
  const rawMuscle =
    (1 - softFactor) * (1 - 0.42 * skinnyFactor) * (gender === 'male' ? 0.92 : 0.72) + shapeMuscleBias;
  const muscleDef = Math.max(0, Math.min(1, rawMuscle * (1 - 0.72 * softFactor)));

  const buildToneLabel =
    muscleDef > 0.72
      ? 'Defined / Athletic'
      : skinnyFactor > 0.55
      ? 'Slender / Lean'
      : softFactor > 0.55
      ? 'Soft / Full'
      : 'Natural / Toned';

  return {
    gender,
    heightCm,
    weightKg,
    shape,
    bmi,
    bmiBand,
    massScale,
    heightScale,
    skeletalScale,
    shapeFactors: sf,
    muscleDef,
    skinnyFactor,
    softFactor,
    buildToneLabel,
    hasCustomMeasurements: hasChestOverride || hasWaistOverride || hasHipOverride,
    autoMeasurementsCm: {
      chest: autoChestCm,
      waist: autoWaistCm,
      hip: autoHipCm,
      shoulder: shoulderCm,
      inseam: inseamCm,
    },
    measurementsCm: {
      chest: chestCm,
      waist: waistCm,
      hip: hipCm,
      shoulder: shoulderCm,
      inseam: inseamCm,
    },
    measurementsIn: {
      chest: Math.round(chestCm / 2.54),
      waist: Math.round(waistCm / 2.54),
      hip: Math.round(hipCm / 2.54),
      shoulder: Number((shoulderCm / 2.54).toFixed(1)),
      inseam: Math.round(inseamCm / 2.54),
    },
    radiiScale: {
      shoulder: (0.88 + 0.12 * massScale) * sf.shoulder,
      chest: (0.18 + 0.82 * chestMass) * sf.chest * chestRatio,
      waist: (0.12 + 0.88 * waistMass) * sf.waist * waistRatio,
      hip: (0.18 + 0.82 * hipMass) * sf.hip * hipRatio,
      thigh: (0.20 + 0.80 * limbMass) * sf.thigh * (0.6 + 0.4 * hipRatio),
      arm: (0.24 + 0.76 * limbMass) * sf.arm * (0.7 + 0.3 * chestRatio),
    },
  };
}

const SIZE_CHARTS = {
  female: {
    top: [
      { size: 'XS', chest: 81, waist: 64, hip: 89 },
      { size: 'S', chest: 86, waist: 69, hip: 94 },
      { size: 'M', chest: 91, waist: 74, hip: 99 },
      { size: 'L', chest: 97, waist: 80, hip: 105 },
      { size: 'XL', chest: 104, waist: 87, hip: 112 },
      { size: '2XL', chest: 112, waist: 96, hip: 120 },
      { size: '3XL', chest: 121, waist: 105, hip: 129 },
    ],
    bottom: [
      { size: 'XS (26)', waist: 66, hip: 90 },
      { size: 'S (28)', waist: 71, hip: 95 },
      { size: 'M (30)', waist: 76, hip: 100 },
      { size: 'L (32)', waist: 82, hip: 106 },
      { size: 'XL (34)', waist: 89, hip: 113 },
      { size: '2XL (36)', waist: 97, hip: 121 },
      { size: '3XL (38)', waist: 106, hip: 130 },
    ],
  },
  male: {
    top: [
      { size: 'XS', chest: 89, waist: 74, hip: 90 },
      { size: 'S', chest: 94, waist: 79, hip: 94 },
      { size: 'M', chest: 99, waist: 84, hip: 99 },
      { size: 'L', chest: 105, waist: 90, hip: 105 },
      { size: 'XL', chest: 112, waist: 97, hip: 111 },
      { size: '2XL', chest: 119, waist: 105, hip: 118 },
      { size: '3XL', chest: 127, waist: 114, hip: 126 },
    ],
    bottom: [
      { size: '28 (XS)', waist: 72, hip: 89 },
      { size: '30 (S)', waist: 77, hip: 94 },
      { size: '32 (M)', waist: 82, hip: 99 },
      { size: '34 (L)', waist: 87, hip: 104 },
      { size: '36 (XL)', waist: 93, hip: 109 },
      { size: '38 (2XL)', waist: 99, hip: 115 },
      { size: '40 (3XL)', waist: 106, hip: 122 },
    ],
  },
};

export function recommendSize(metrics, slot = 'top', fitPref = 'regular', garmentStyle = 'tshirt') {
  const chart =
    slot === 'bottom'
      ? SIZE_CHARTS[metrics.gender].bottom
      : SIZE_CHARTS[metrics.gender].top;

  const easeBias =
    fitPref === 'snug' ? -2.2 : fitPref === 'relaxed' ? 3.0 : fitPref === 'oversized' ? 4.8 : 0.4;
  // Oversized / kurta already run roomy so don't over-upsize twice
  const styleAdj =
    garmentStyle === 'oversized_tee' ? -3.2 : garmentStyle === 'kurta' ? 1.5 : garmentStyle === 'blazer' ? 2.0 : 0;

  const m = metrics.measurementsCm;
  const targetChest = m.chest + easeBias + styleAdj;
  const targetWaist = m.waist + easeBias * 0.8 + (garmentStyle === 'palazzo' ? -1 : 0);
  const targetHip = m.hip + easeBias * 0.85;

  const matchesSize = (row) => {
    if (slot === 'bottom') {
      return (
        row.waist >= targetWaist - 1.2 &&
        row.hip >= targetHip - 2.0
      );
    }

    if (slot === 'dress') {
      return (
        row.chest >= targetChest - 1.0 &&
        row.hip >= targetHip - 1.5 &&
        row.waist >= targetWaist - 2.0
      );
    }

    return (
      row.chest >= targetChest - 1.2 &&
      row.waist >= targetWaist - 3.5
    );
  };

  const chosenIdx = chart.findIndex(matchesSize);

  if (chosenIdx === -1) {
    return {
      size: null,
      alternateSize: null,
      status: 'out_of_range',
      confidence: null,
      chartSource: 'generic',
      reasons: [
        'No size in the generic chart meets the selected measurements and fit preference.',
        'Check the retailer size chart.',
      ],
      bars: {
        chest: null,
        waist: null,
        hip: null,
        length: null,
      },
    };
  }

  const chosen = chart[chosenIdx];
  const alternate = chart[chosenIdx + 1];
  const alt = alternate && matchesSize(alternate)
    ? alternate.size
    : null;

  // Compute fit bars (0 = tight, 50 = ideal, 100 = very loose)
  const clamp = (v) => Math.max(12, Math.min(92, Math.round(v)));
  const chestDiff = slot === 'bottom' ? 0 : chosen.chest - m.chest;
  const waistDiff = chosen.waist - m.waist;
  const hipDiff = chosen.hip - m.hip;

  const reasons = [];
  if (slot !== 'bottom') {
    reasons.push(`Chest ~${metrics.measurementsIn.chest}" suggests ${chosen.size}`);
  } else {
    reasons.push(`Waist ~${metrics.measurementsIn.waist}" suggests ${chosen.size}`);
  }
  if (fitPref === 'relaxed' || fitPref === 'oversized') {
    reasons.push(`+${fitPref} drape room`);
  }
  if (metrics.shape === 'pear' && slot !== 'top') {
    reasons.push('Sized for hip comfort');
  }
  if (metrics.shape === 'athletic' && slot === 'top') {
    reasons.push('Accommodates broader shoulders');
  }
  return {
    size: chosen.size,
    alternateSize: alt,
    status: 'estimated_match',
    confidence: null,
    chartSource: 'generic',
    reasons,
    bars: {
      chest: slot === 'bottom' ? null : { score: clamp(50 + chestDiff * 4.5), label: diffLabel(chestDiff) },
      waist: { score: clamp(50 + waistDiff * 4.0), label: diffLabel(waistDiff) },
      hip: { score: clamp(50 + hipDiff * 3.8), label: diffLabel(hipDiff) },
      length: null,
    },
  };
}

function diffLabel(diffCm) {
  if (diffCm < -2) return 'Snug';
  if (diffCm <= 2.5) return 'Just right';
  if (diffCm <= 6.5) return 'Comfortable';
  return 'Roomy';
}

// Match the fit and style adjustments in backend/src/services/sizeEngine.js.
const BRAND_FIT_OFFSETS_CM = { snug: -2, regular: 0, relaxed: 2.5, oversized: 4.5 };
const BRAND_CHEST_STYLE_OFFSETS_CM = { oversized_tee: -3, kurta: 1.5, blazer: 1.8 };
const BRAND_SLOT_TOLERANCES_CM = {
  top: { chest: 1, waist: 3 },
  bottom: { waist: 1, hip: 1.5 },
  dress: { chest: 1, waist: 2, hip: 1.5 },
};
const FIT_BAR_SCALES = { chest: 4.5, waist: 4, hip: 3.8 };

export function recommendItemSize(metrics, item, fitPref = 'regular', charts) {
  const { slot, style } = item;
  const brand = (item.sizeChartBrand || item.brand || '').trim().toLowerCase();
  const chart = charts?.get(`${slot}:${brand}`) ?? charts?.get(`${slot}:standard`);
  if (!chart) return recommendSize(metrics, slot, fitPref, style);

  const tolerances = BRAND_SLOT_TOLERANCES_CM[slot];
  const regions = Object.keys(tolerances);
  const { chest, waist, hip } = metrics.measurementsCm;
  const measurements = { chest, waist, hip };
  const ease = BRAND_FIT_OFFSETS_CM[fitPref] ?? 0;
  const targets = {
    chest: chest + ease + (BRAND_CHEST_STYLE_OFFSETS_CM[style] ?? 0),
    waist: waist + ease * 0.8 + (style === 'palazzo' ? -1 : 0),
    hip: hip + ease * 0.85,
  };
  const covered = regions.every(region => {
    const ranges = chart.rows.map(row => row.ranges[region]);
    return measurements[region] >= Math.min(...ranges.map(range => range[0]))
      && measurements[region] <= Math.max(...ranges.map(range => range[1]));
  });
  const [chosen, alternate] = covered ? chart.rows.filter(row => regions.every(region =>
    row.ranges[region][1] >= targets[region] - tolerances[region]
  )) : [];
  const bars = { chest: null, waist: null, hip: null, length: null };
  for (const [region, scale] of Object.entries(FIT_BAR_SCALES)) {
    const range = chosen?.ranges[region];
    if (!range || (slot === 'bottom' && region === 'chest')) continue;
    const diff = (range[0] + range[1]) / 2 - measurements[region];
    bars[region] = { score: Math.max(12, Math.min(92, Math.round(50 + diff * scale))), label: diffLabel(diff) };
  }

  return {
    size: chosen?.size ?? null,
    alternateSize: alternate?.size ?? null,
    status: chosen ? 'estimated_match' : 'out_of_range',
    confidence: null,
    chartSource: chart.brand.toLowerCase() === 'standard' ? 'standard' : 'brand',
    chart,
    reasons: chosen
      ? [`Matched to your body measurements with a ${fitPref} fit preference.`]
      : ['Your measurements and fit preference are outside the available chart.'],
    bars,
  };
}
