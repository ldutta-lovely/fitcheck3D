export const HEIGHT_OPTIONS_CM = [];
for (let ft = 4; ft <= 6; ft++) {
  const maxIn = ft === 6 ? 6 : 11;
  for (let inch = 0; inch <= maxIn; inch++) {
    const totalIn = ft * 12 + inch;
    const cm = Math.round(totalIn * 2.54);
    HEIGHT_OPTIONS_CM.push({
      cm,
      ft,
      inch,
      label: `${ft}'${inch}"`,
      fullLabel: `${ft}'${inch}" (${cm} cm)`,
    });
  }
}

export const BODY_SHAPES = {
  female: [
    { id: 'slim', label: 'Slim', desc: 'Narrower frame & shoulders', shoulder: 0.94, chest: 0.92, waist: 0.90, hip: 0.93, thigh: 0.91, arm: 0.91 },
    { id: 'balanced', label: 'Hourglass', desc: 'Defined waist, balanced hips', shoulder: 1.00, chest: 1.03, waist: 0.88, hip: 1.06, thigh: 1.02, arm: 0.97 },
    { id: 'pear', label: 'Pear', desc: 'Fuller hips & thighs', shoulder: 0.93, chest: 0.94, waist: 0.94, hip: 1.13, thigh: 1.11, arm: 0.95 },
    { id: 'athletic', label: 'Athletic', desc: 'Broader shoulders, straighter waist', shoulder: 1.08, chest: 1.01, waist: 1.00, hip: 0.97, thigh: 1.03, arm: 1.08 },
    { id: 'apple', label: 'Soft Mid', desc: 'Fuller midsection & bust', shoulder: 1.01, chest: 1.09, waist: 1.14, hip: 1.02, thigh: 1.01, arm: 1.06 },
  ],
  male: [
    { id: 'slim', label: 'Lean', desc: 'Slender frame & narrower chest', shoulder: 0.93, chest: 0.91, waist: 0.90, hip: 0.93, thigh: 0.90, arm: 0.90 },
    { id: 'balanced', label: 'Average', desc: 'Classic everyday proportions', shoulder: 1.00, chest: 1.00, waist: 1.00, hip: 1.00, thigh: 1.00, arm: 1.00 },
    { id: 'athletic', label: 'Athletic', desc: 'Broad shoulders, tapered waist', shoulder: 1.12, chest: 1.08, waist: 0.91, hip: 0.97, thigh: 1.06, arm: 1.15 },
    { id: 'broad', label: 'Broad', desc: 'Sturdy chest, fuller build', shoulder: 1.10, chest: 1.10, waist: 1.08, hip: 1.06, thigh: 1.09, arm: 1.11 },
    { id: 'apple', label: 'Soft Mid', desc: 'Fuller waist & midsection', shoulder: 1.01, chest: 1.06, waist: 1.18, hip: 1.07, thigh: 1.04, arm: 1.04 },
  ],
};

export const SKIN_TONES = [
  { id: 'porcelain', label: 'Fair', hex: '#e3c1a9', lip: '#c78c82', hair: '#2e221b' },
  { id: 'light', label: 'Light Warm', hex: '#dfb997', lip: '#b9776d', hair: '#241b16' },
  { id: 'wheatish', label: 'Wheatish', hex: '#c89b74', lip: '#a3655b', hair: '#1d1714' },
  { id: 'tan', label: 'Medium Tan', hex: '#ad7d55', lip: '#8a5248', hair: '#191412' },
  { id: 'brown', label: 'Deep Brown', hex: '#835838', lip: '#6a3e36', hair: '#141110' },
  { id: 'espresso', label: 'Rich Dark', hex: '#5d3b26', lip: '#4e2d26', hair: '#110f0e' },
];

export const FIT_OPTIONS = [
  { id: 'snug', label: 'Snug', ease: 0.008, desc: 'Close to body' },
  { id: 'regular', label: 'Regular', ease: 0.018, desc: 'Everyday drape' },
  { id: 'relaxed', label: 'Relaxed', ease: 0.032, desc: 'Extra room & movement' },
  { id: 'oversized', label: 'Oversized', ease: 0.048, desc: 'Drop-shoulder boxy look' },
];

export const PATTERNS = [
  { id: 'cotton', label: 'Solid Cotton' },
  { id: 'linen', label: 'Textured Linen' },
  { id: 'denim', label: 'Washed Denim' },
  { id: 'stripes', label: 'Vertical Stripes' },
  { id: 'checks', label: 'Classic Checks' },
  { id: 'blockprint', label: 'Block Print' },
  { id: 'floral', label: 'Subtle Floral' },
  { id: 'graphic', label: 'Minimal Graphic' },
];

export const PLATFORMS = {
  myntra: {
    id: 'myntra',
    name: 'Myntra',
    color: '#ff3f6c',
    bg: '#fff0f3',
    defaultRate: 8.5,
    network: 'Cuelinks / Admitad',
    validationDays: 60,
    domainHint: 'myntra.com',
  },
  amazon: {
    id: 'amazon',
    name: 'Amazon India',
    color: '#d97706',
    bg: '#fff7ed',
    defaultRate: 5.0,
    network: 'Amazon Associates',
    validationDays: 30,
    domainHint: 'amazon.in',
  },
  flipkart: {
    id: 'flipkart',
    name: 'Flipkart',
    color: '#2563eb',
    bg: '#eff6ff',
    defaultRate: 6.5,
    network: 'Admitad / Cuelinks',
    validationDays: 45,
    domainHint: 'flipkart.com',
  },
  meesho: {
    id: 'meesho',
    name: 'Meesho',
    color: '#9333ea',
    bg: '#faf5ff',
    defaultRate: 11.0,
    network: 'Meesho Creator / EarnKaro',
    validationDays: 45,
    domainHint: 'meesho.com',
  },
  ajio: {
    id: 'ajio',
    name: 'AJIO',
    color: '#28465b',
    bg: '#edf4f7',
    defaultRate: 8.0,
    network: 'Cuelinks',
  },
  other: {
    id: 'other',
    name: 'Partner Store',
    color: '#4a6b5b',
    bg: '#f0f5f2',
    defaultRate: 8.0,
    network: 'Custom Affiliate',
    validationDays: 30,
    domainHint: 'store.com',
  },
};

export const STORE_MODELS = {
  female: { heightCm: 173, weightKg: 52, shape: 'slim', label: 'Typical Catalog Model (5\'8", 52 kg)' },
  male: { heightCm: 185, weightKg: 70, shape: 'athletic', label: 'Typical Catalog Model (6\'1", 70 kg)' },
};

export const DEFAULT_PARTNER_CONFIG = {
  amazonTag: 'fitcheck3d-21',
  cuelinksPid: 'FITCHECK_PID',
  admitadCode: 'fitcheck3d',
  meeshoCreatorId: 'fitcheck3d',
  customTemplate: '{url}?utm_source=fitcheck3d&ref=affiliate',
  preferAppDeepLink: true,
  showCommissionBadges: false,
};

export const GARMENT_STYLES = {
  top: [
    { id: 'tshirt', label: 'Crew T-Shirt' },
    { id: 'oversized_tee', label: 'Oversized Tee' },
    { id: 'shirt', label: 'Button Shirt' },
    { id: 'kurta', label: 'Straight Kurta' },
    { id: 'hoodie', label: 'Pullover Hoodie' },
    { id: 'croptop', label: 'Crop Top', gender: 'female' },
    { id: 'blazer', label: 'Tailored Blazer' },
  ],
  bottom: [
    { id: 'jeans', label: 'Straight Jeans' },
    { id: 'trousers', label: 'Relaxed Trousers' },
    { id: 'palazzo', label: 'Wide Palazzo', gender: 'female' },
    { id: 'skirt', label: 'Midi Skirt', gender: 'female' },
    { id: 'joggers', label: 'Tapered Joggers' },
    { id: 'shorts', label: 'Casual Shorts' },
  ],
  dress: [
    { id: 'midi_dress', label: 'A-Line Midi Dress', gender: 'female' },
    { id: 'mini_dress', label: 'Flared Mini Dress', gender: 'female' },
    { id: 'tube_dress', label: 'Tube Mini Dress', gender: 'female' },
    { id: 'anarkali', label: 'Anarkali Kurta', gender: 'female' },
  ],
};

export const COLOR_SWATCHES = [
  { hex: '#f4f1ea', name: 'Ivory' },
  { hex: '#23262c', name: 'Charcoal' },
  { hex: '#1e3a5f', name: 'Indigo Navy' },
  { hex: '#8f3d2e', name: 'Terracotta' },
  { hex: '#4f6b58', name: 'Sage Olive' },
  { hex: '#c8a97e', name: 'Warm Sand' },
  { hex: '#6f4a68', name: 'Plum Wine' },
  { hex: '#4b6e8c', name: 'Denim Blue' },
  { hex: '#d4a3a0', name: 'Dusty Rose' },
  { hex: '#b8862b', name: 'Marigold' },
  { hex: '#3e3531', name: 'Espresso' },
  { hex: '#6b7280', name: 'Slate Grey' },
];
