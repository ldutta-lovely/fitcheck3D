/**
 * Server-side brand size-chart matching engine (Day 6 & Day 10 handover).
 */

function midpoint(minVal, maxVal) {
  if (minVal !== null && maxVal !== null) return (Number(minVal) + Number(maxVal)) / 2;
  if (minVal !== null) return Number(minVal);
  if (maxVal !== null) return Number(maxVal);
  return null;
}

function diffLabel(diffCm) {
  if (diffCm < -2) return 'Snug';
  if (diffCm <= 2.5) return 'Just right';
  if (diffCm <= 6.5) return 'Comfortable';
  return 'Roomy';
}

function clampScore(v) {
  return Math.max(12, Math.min(92, Math.round(v)));
}

/**
 * Recommends a garment size against normalized brand_size_charts rows.
 */
export function matchBrandSize({
  rows,
  chestCm,
  waistCm,
  hipCm,
  slot = 'top',
  fitPref = 'regular',
  style = 'tshirt',
}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  // Always sort smallest-to-largest deterministically regardless of DB UUID order
  const sortedRows = [...rows].sort((a, b) => {
    const aKey = a.chestMinCm ?? a.waistMinCm ?? a.hipMinCm ?? 0;
    const bKey = b.chestMinCm ?? b.waistMinCm ?? b.hipMinCm ?? 0;
    return Number(aKey) - Number(bKey);
  });

  const easeBias =
    fitPref === 'snug' ? -2.0 : fitPref === 'relaxed' ? 2.5 : fitPref === 'oversized' ? 4.5 : 0.0;
  const styleAdj =
    style === 'oversized_tee' ? -3.0 : style === 'kurta' ? 1.5 : style === 'blazer' ? 1.8 : 0;

  const targetChest = (chestCm ?? 92) + easeBias + styleAdj;
  const targetWaist = (waistCm ?? 76) + easeBias * 0.8 + (style === 'palazzo' ? -1.0 : 0);
  const targetHip = (hipCm ?? 96) + easeBias * 0.85;

  let chosenIdx = sortedRows.length - 1;
  for (let i = 0; i < sortedRows.length; i++) {
    const r = sortedRows[i];
    const maxC = r.chestMaxCm ?? r.chestMinCm ?? 999;
    const maxW = r.waistMaxCm ?? r.waistMinCm ?? 999;
    const maxH = r.hipMaxCm ?? r.hipMinCm ?? 999;

    if (slot === 'bottom') {
      if (maxW >= targetWaist - 1.0 && maxH >= targetHip - 1.5) {
        chosenIdx = i;
        break;
      }
    } else if (slot === 'dress') {
      if (maxC >= targetChest - 1.0 && maxH >= targetHip - 1.5 && maxW >= targetWaist - 2.0) {
        chosenIdx = i;
        break;
      }
    } else if (maxC >= targetChest - 1.0 && maxW >= targetWaist - 3.0) {
      chosenIdx = i;
      break;
    }
  }

  const chosen = sortedRows[chosenIdx];
  const prefersDownAlternate = fitPref === 'snug' || fitPref === 'relaxed' || fitPref === 'oversized';
  const alternate =
    chosenIdx > 0 && prefersDownAlternate
      ? sortedRows[chosenIdx - 1].sizeLabel
      : chosenIdx < sortedRows.length - 1
      ? sortedRows[chosenIdx + 1].sizeLabel
      : null;

  const chestMid = midpoint(chosen.chestMinCm, chosen.chestMaxCm);
  const waistMid = midpoint(chosen.waistMinCm, chosen.waistMaxCm);
  const hipMid = midpoint(chosen.hipMinCm, chosen.hipMaxCm);

  const chestDiff = chestMid !== null && chestCm !== null && chestCm !== undefined ? chestMid - chestCm : 0;
  const waistDiff = waistMid !== null && waistCm !== null && waistCm !== undefined ? waistMid - waistCm : 0;
  const hipDiff = hipMid !== null && hipCm !== null && hipCm !== undefined ? hipMid - hipCm : 0;

  return {
    brand: chosen.brand,
    size: chosen.sizeLabel,
    alternateSize: alternate,
    confidence: 90,
    bars: {
      chest: slot === 'bottom' || chestMid === null ? null : { score: clampScore(50 + chestDiff * 4.5), label: diffLabel(chestDiff) },
      waist: waistMid === null ? null : { score: clampScore(50 + waistDiff * 4.0), label: diffLabel(waistDiff) },
      hip: hipMid === null ? null : { score: clampScore(50 + hipDiff * 3.8), label: diffLabel(hipDiff) },
    },
  };
}
