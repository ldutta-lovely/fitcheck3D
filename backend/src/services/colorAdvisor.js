export const VALID_SKIN_TONES = ['fair', 'medium', 'wheatish', 'olive', 'dusky', 'deep'];
export const VALID_OCCASIONS = ['casual', 'office', 'festive', 'date', 'streetwear'];

const SKIN_TONE_PROFILES = {
  fair: {
    undertone: 'cool-neutral',
    bestFamilies: ['navy', 'olive', 'plum', 'rose', 'charcoal', 'emerald'],
    note: 'Soft jewel tones and rich dark neutrals add definition without washing out fair complexions.',
  },
  medium: {
    undertone: 'balanced',
    bestFamilies: ['navy', 'terracotta', 'olive', 'ivory', 'beige', 'plum'],
    note: 'Warm earth shades and crisp off-whites balance medium undertones effortlessly.',
  },
  wheatish: {
    undertone: 'warm-golden',
    bestFamilies: ['terracotta', 'mustard', 'olive', 'ivory', 'navy', 'emerald'],
    note: 'Earthy rust, mustard gold, emerald, and warm ivory illuminate golden wheatish skin tones.',
  },
  olive: {
    undertone: 'olive-neutral',
    bestFamilies: ['ivory', 'charcoal', 'terracotta', 'navy', 'emerald', 'rose'],
    note: 'Deep greens, warm terracotta, crisp cream, and burgundy complement olive undertones.',
  },
  dusky: {
    undertone: 'warm-rich',
    bestFamilies: ['mustard', 'ivory', 'coral', 'emerald', 'terracotta', 'blue'],
    note: 'Radiant ochre, clean ivory, coral, and jewel emerald create high-impact warmth on dusky skin.',
  },
  deep: {
    undertone: 'deep-neutral',
    bestFamilies: ['ivory', 'mustard', 'rose', 'blue', 'olive', 'terracotta'],
    note: 'Crisp cream whites, vibrant marigold, pastel blush, and cobalt create crisp silhouette contrast.',
  },
};

export const WARDROBE_PALETTE = [
  { key: 'ivory', name: 'Warm Ivory', hex: '#f4f1ea', category: 'neutral', catalogColor: '#f4f1ea' },
  { key: 'charcoal', name: 'Charcoal Black', hex: '#23262c', category: 'neutral', catalogColor: '#23262c' },
  { key: 'navy', name: 'Midnight Navy', hex: '#1e3a5f', category: 'cool', catalogColor: '#1e3a5f' },
  { key: 'blue', name: 'Indigo Slate', hex: '#4b6e8c', category: 'cool', catalogColor: '#4b6e8c' },
  { key: 'olive', name: 'Sage Olive', hex: '#4f6b58', category: 'earth', catalogColor: '#4f6b58' },
  { key: 'emerald', name: 'Forest Emerald', hex: '#1f6f54', category: 'jewel', catalogColor: '#4f6b58' },
  { key: 'terracotta', name: 'Terracotta Rust', hex: '#8f3d2e', category: 'warm', catalogColor: '#8f3d2e' },
  { key: 'coral', name: 'Sunset Coral', hex: '#d96b52', category: 'warm', catalogColor: '#8f3d2e' },
  { key: 'mustard', name: 'Marigold Mustard', hex: '#b8862b', category: 'warm', catalogColor: '#b8862b' },
  { key: 'beige', name: 'Warm Khaki Sand', hex: '#c8a97e', category: 'neutral', catalogColor: '#c8a97e' },
  { key: 'rose', name: 'Dusty Blush', hex: '#d4a3a0', category: 'pastel', catalogColor: '#d4a3a0' },
  { key: 'plum', name: 'Royal Wine Plum', hex: '#6f4a68', category: 'jewel', catalogColor: '#6f4a68' },
  { key: 'grey', name: 'Stone Grey', hex: '#6b7280', category: 'neutral', catalogColor: '#6b7280' },
];

const COLOR_ALIASES = {
  white: '#f4f1ea',
  'off-white': '#f4f1ea',
  offwhite: '#f4f1ea',
  cream: '#f4f1ea',
  black: '#23262c',
  gray: '#6b7280',
  khaki: '#c8a97e',
  tan: '#c8a97e',
  rust: '#8f3d2e',
  maroon: '#6f4a68',
  burgundy: '#6f4a68',
  wine: '#6f4a68',
  blush: '#d4a3a0',
  pink: '#d4a3a0',
  gold: '#b8862b',
  yellow: '#b8862b',
  green: '#4f6b58',
};

export function normalizeColorInput(rawColor) {
  if (typeof rawColor !== 'string') return null;
  const trimmed = rawColor.trim().toLowerCase();
  if (!trimmed) return null;

  const byName = WARDROBE_PALETTE.find(
    (c) => c.key === trimmed || c.name.toLowerCase() === trimmed
  );
  if (byName) return byName.hex;

  if (COLOR_ALIASES[trimmed]) {
    return COLOR_ALIASES[trimmed];
  }

  const shortHex = trimmed.match(/^#([0-9a-f]{3})$/);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: Math.round(h * 60), s, l };
}

function relativeLuminance({ r, g, b }) {
  const conv = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
}

function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexToRgb(hexA));
  const lb = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

function hueDistance(h1, h2) {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 360 - diff);
}

function classifyHarmony(baseHsl, candHsl, candCategory, ratio) {
  if (candCategory === 'neutral' || baseHsl.s < 0.14) {
    return ratio >= 3.0 ? 'Crisp Neutral Balance' : 'Tonal Neutral Layer';
  }
  const dist = hueDistance(baseHsl.h, candHsl.h);
  if (dist >= 145) return 'Complementary Pop';
  if (dist >= 95) return 'Split-Triadic Accent';
  if (dist <= 35) return 'Monochrome Tonal';
  return 'Analogous Blend';
}

const OCCASION_BONUS = {
  casual: new Set(['blue', 'ivory', 'beige', 'olive', 'rose', 'charcoal']),
  office: new Set(['navy', 'ivory', 'charcoal', 'beige', 'grey', 'blue']),
  festive: new Set(['terracotta', 'mustard', 'ivory', 'plum', 'emerald']),
  date: new Set(['charcoal', 'plum', 'terracotta', 'rose', 'navy', 'ivory']),
  streetwear: new Set(['charcoal', 'olive', 'beige', 'ivory', 'mustard']),
};

function buildAccessoryNote(occasion, gender, complementHex) {
  if (occasion === 'festive') {
    return gender === 'female'
      ? 'Pair with antique gold jhumkas and embroidered mojris'
      : 'Finish with tan kolhapuri loafers and a woven pocket square';
  }
  if (occasion === 'office') {
    return 'Keep metals minimal (silver/matte dial watch) with structured leather loafers';
  }
  if (occasion === 'streetwear') {
    return 'Add clean chunky white/gum sneakers and minimalist silver chains';
  }
  const isLight = relativeLuminance(hexToRgb(complementHex)) > 0.5;
  return isLight
    ? 'Anchor light bottoms with tan/espresso footwear'
    : 'Clean white or muted suede sneakers balance dark lowers sharply';
}

/**
 * Computes scored outfit color combinations grounded in color wheel distance, WCAG luminance contrast,
 * skin-tone harmony, and occasion appropriateness.
 */
export function recommendColorCombinations({
  baseColor,
  skinToneId = 'wheatish',
  gender = 'female',
  slot = 'top',
  occasion = 'casual',
  limit = 4,
} = {}) {
  const normalizedHex = normalizeColorInput(baseColor);
  if (!normalizedHex) {
    return { ok: false, error: 'baseColor must be a valid #RGB/#RRGGBB hex or named wardrobe color' };
  }
  if (typeof skinToneId !== 'string' || !skinToneId.trim()) {
    return { ok: false, error: `skinToneId must be one of: ${VALID_SKIN_TONES.join(', ')}` };
  }
  const tone = skinToneId.trim().toLowerCase();
  const skinProfile = SKIN_TONE_PROFILES[tone];
  if (!skinProfile) {
    return { ok: false, error: `skinToneId must be one of: ${VALID_SKIN_TONES.join(', ')}` };
  }

  const baseHsl = rgbToHsl(hexToRgb(normalizedHex));
  const occSet = OCCASION_BONUS[occasion] || OCCASION_BONUS.casual;
  const bestForSkin = new Set(skinProfile.bestFamilies);
  const targetSlot = slot === 'bottom' ? 'top' : slot === 'dress' ? 'layer' : 'bottom';

  const scored = WARDROBE_PALETTE.filter((cand) => cand.hex !== normalizedHex).map((cand) => {
    const candHsl = rgbToHsl(hexToRgb(cand.hex));
    const ratio = contrastRatio(normalizedHex, cand.hex);
    const harmonyType = classifyHarmony(baseHsl, candHsl, cand.category, ratio);

    let score = 68;
    if (ratio >= 2.2 && ratio <= 9.5) score += 10;
    else if (ratio > 9.5) score += 7;
    if (bestForSkin.has(cand.key)) score += 9;
    if (occSet.has(cand.key)) score += 8;
    if (harmonyType === 'Crisp Neutral Balance' || harmonyType === 'Complementary Pop') score += 5;

    const boundedScore = Math.max(70, Math.min(98, Math.round(score)));
    const reason = `${harmonyType} pairing (${ratio}:1 contrast) tuned for ${tone} (${skinProfile.undertone}) undertones & ${occasion} styling.`;

    return {
      colorKey: cand.key,
      name: cand.name,
      hex: cand.hex,
      catalogColor: cand.catalogColor,
      targetSlot,
      harmonyType,
      score: boundedScore,
      contrastRatio: ratio,
      reason,
      stylingTip: buildAccessoryNote(occasion, gender, cand.hex),
    };
  });

  scored.sort((a, b) => b.score - a.score || b.contrastRatio - a.contrastRatio);

  return {
    ok: true,
    input: {
      baseColor: normalizedHex,
      skinToneId: tone,
      undertone: skinProfile.undertone,
      gender,
      slot,
      occasion,
    },
    skinGuidance: skinProfile.note,
    recommendations: scored.slice(0, Math.max(1, Math.min(8, Math.floor(Number(limit) || 4)))),
  };
}
