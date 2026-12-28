/**
 * Day 8: Curated seed catalog of 120 realistic Women & Men outfits
 * across Myntra, Amazon India, Flipkart, and Meesho (30 per platform).
 */

const COLORS = [
  { name: 'Terracotta', hex: '#8f3d2e' },
  { name: 'Ivory', hex: '#f4f1ea' },
  { name: 'Charcoal', hex: '#23262c' },
  { name: 'Indigo Navy', hex: '#1e3a5f' },
  { name: 'Sage Olive', hex: '#4f6b58' },
  { name: 'Warm Sand', hex: '#c8a97e' },
  { name: 'Plum Wine', hex: '#6f4a68' },
  { name: 'Denim Blue', hex: '#4b6e8c' },
  { name: 'Dusty Rose', hex: '#d4a3a0' },
  { name: 'Marigold', hex: '#b8862b' },
];

const PLATFORM_META = {
  myntra: { rate: 8.5, url: (slug, idx) => `https://www.myntra.com/apparel/${slug}/${2800100 + idx}/buy` },
  amazon: { rate: 5.0, url: (slug, idx) => `https://www.amazon.in/${slug}/dp/B0FC3D${String(idx).padStart(4, '0')}` },
  flipkart: { rate: 6.5, url: (slug, idx) => `https://www.flipkart.com/${slug}/p/itmfc3d${1000 + idx}` },
  meesho: { rate: 11.0, url: (slug, idx) => `https://www.meesho.com/${slug}/p/fc${300 + idx}` },
};

const WOMEN_TEMPLATES = [
  { slot: 'top', style: 'kurta', brand: 'Anouk', sizeChartBrand: 'Anouk', pattern: 'blockprint', fabric: '100% Breathable Cotton', title: 'Block-Print Straight Cotton Kurta', basePrice: 899 },
  { slot: 'top', style: 'kurta', brand: 'Libas', sizeChartBrand: 'Libas', pattern: 'floral', fabric: 'Soft Viscose Rayon', title: 'Floral Yoke Embroidered Kurta', basePrice: 1099 },
  { slot: 'top', style: 'oversized_tee', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'cotton', fabric: '220 GSM Combed Cotton', title: 'Relaxed Heavyweight Drop-Shoulder Tee', basePrice: 799 },
  { slot: 'top', style: 'shirt', brand: 'Zara', sizeChartBrand: 'Zara', pattern: 'stripes', fabric: 'Linen-Cotton Poplin', title: 'Crisp Striped Poplin Button Shirt', basePrice: 1899 },
  { slot: 'top', style: 'croptop', brand: 'Tokyo Talkies', sizeChartBrand: 'Standard', pattern: 'cotton', fabric: 'Stretch Cotton Rib', title: 'Ribbed Square-Neck Crop Top', basePrice: 449 },
  { slot: 'top', style: 'hoodie', brand: 'Roadster', sizeChartBrand: 'Roadster', pattern: 'cotton', fabric: 'Brushed Cotton Fleece', title: 'Everyday Relaxed Pullover Hoodie', basePrice: 1199 },
  { slot: 'top', style: 'blazer', brand: 'Zara', sizeChartBrand: 'Zara', pattern: 'linen', fabric: 'Tailored Suiting Twill', title: 'Structured Single-Breasted Blazer', basePrice: 2799 },
  { slot: 'top', style: 'tshirt', brand: "Levi's", sizeChartBrand: "Levi's", pattern: 'graphic', fabric: '100% Organic Jersey', title: 'Classic Crewneck Essential Tee', basePrice: 849 },
  { slot: 'bottom', style: 'jeans', brand: "Levi's", sizeChartBrand: "Levi's", pattern: 'denim', fabric: '12oz Comfort Stretch Denim', title: 'High-Rise Straight Leg Jeans', basePrice: 2199 },
  { slot: 'bottom', style: 'palazzo', brand: 'Libas', sizeChartBrand: 'Libas', pattern: 'linen', fabric: 'Airy Cotton Linen', title: 'Flared Solid Linen Palazzo', basePrice: 649 },
  { slot: 'bottom', style: 'skirt', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'floral', fabric: 'Flowy Viscose Crepe', title: 'Pleated A-Line Midi Skirt', basePrice: 1299 },
  { slot: 'bottom', style: 'trousers', brand: 'Zara', sizeChartBrand: 'Zara', pattern: 'linen', fabric: 'Poly-Viscose Drape', title: 'High-Waist Wide Tailored Trousers', basePrice: 1999 },
  { slot: 'bottom', style: 'joggers', brand: 'Roadster', sizeChartBrand: 'Roadster', pattern: 'cotton', fabric: 'French Terry Knit', title: 'Tapered Lounge Fleece Joggers', basePrice: 799 },
  { slot: 'dress', style: 'midi_dress', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'floral', fabric: 'Georgette with Lining', title: 'A-Line Meadow Midi Dress', basePrice: 1499 },
  { slot: 'dress', style: 'anarkali', brand: 'Anouk', sizeChartBrand: 'Anouk', pattern: 'blockprint', fabric: 'Soft Rayon Slub', title: 'Festive Flared Anarkali Kurta Gown', basePrice: 1399 },
];

const MEN_TEMPLATES = [
  { slot: 'top', style: 'oversized_tee', brand: 'Snitch', sizeChartBrand: 'Snitch', pattern: 'graphic', fabric: '240 GSM French Terry', title: 'Heavyweight Oversized Boxy Tee', basePrice: 899 },
  { slot: 'top', style: 'tshirt', brand: "Levi's", sizeChartBrand: "Levi's", pattern: 'cotton', fabric: '100% Bio-Wash Cotton', title: 'Essential Everyday Crew T-Shirt', basePrice: 749 },
  { slot: 'top', style: 'shirt', brand: 'Roadster', sizeChartBrand: 'Roadster', pattern: 'checks', fabric: 'Brushed Cotton Twill', title: 'Checked Relaxed Flannel Shirt', basePrice: 999 },
  { slot: 'top', style: 'shirt', brand: 'Snitch', sizeChartBrand: 'Snitch', pattern: 'linen', fabric: '100% Pure Linen', title: 'Resort Cuban Collar Linen Shirt', basePrice: 1299 },
  { slot: 'top', style: 'kurta', brand: 'Anouk', sizeChartBrand: 'Anouk', pattern: 'blockprint', fabric: 'Handloom Cotton Silk', title: 'Festive Straight Handloom Kurta', basePrice: 1099 },
  { slot: 'top', style: 'hoodie', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'cotton', fabric: '320 GSM Cotton Fleece', title: 'Relaxed Fit Fleece Pullover Hoodie', basePrice: 1499 },
  { slot: 'top', style: 'blazer', brand: 'Zara', sizeChartBrand: 'Zara', pattern: 'linen', fabric: 'Breathable Linen Blend', title: 'Slim Tailored Linen Blazer', basePrice: 3999 },
  { slot: 'top', style: 'tshirt', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'stripes', fabric: '200 GSM Combed Jersey', title: 'Striped Relaxed Knit Tee', basePrice: 699 },
  { slot: 'bottom', style: 'jeans', brand: "Levi's", sizeChartBrand: "Levi's", pattern: 'denim', fabric: '12oz Rigid Comfort Denim', title: '511 Mid-Wash Straight Jeans', basePrice: 2499 },
  { slot: 'bottom', style: 'jeans', brand: 'Roadster', sizeChartBrand: 'Roadster', pattern: 'denim', fabric: 'Stretch Cotton Denim', title: 'Everyday Tapered Clean Jeans', basePrice: 1199 },
  { slot: 'bottom', style: 'trousers', brand: 'Snitch', sizeChartBrand: 'Snitch', pattern: 'linen', fabric: 'Twill Cotton Stretch', title: 'Pleated Relaxed Chino Trousers', basePrice: 1499 },
  { slot: 'bottom', style: 'trousers', brand: 'Zara', sizeChartBrand: 'Zara', pattern: 'cotton', fabric: 'Structured Suiting Blend', title: 'Tailored Straight Pleat Trousers', basePrice: 2299 },
  { slot: 'bottom', style: 'joggers', brand: 'Roadster', sizeChartBrand: 'Roadster', pattern: 'cotton', fabric: 'French Terry Knit', title: 'Tapered Cargo Cotton Joggers', basePrice: 899 },
  { slot: 'bottom', style: 'shorts', brand: 'H&M', sizeChartBrand: 'H&M', pattern: 'cotton', fabric: 'Washed Cotton Twill', title: 'Relaxed Chino Weekend Shorts', basePrice: 699 },
  { slot: 'bottom', style: 'shorts', brand: 'Snitch', sizeChartBrand: 'Snitch', pattern: 'linen', fabric: 'Linen-Cotton Blend', title: 'Drawstring Summer Linen Shorts', basePrice: 799 },
];

const PLATFORMS_CYCLE = ['myntra', 'amazon', 'flipkart', 'meesho'];

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildCatalogItems() {
  const items = [];
  let seq = 1;

  // 4 platforms x 15 Women templates = 60 Women items
  // 4 platforms x 15 Men templates = 60 Men items => 120 curated products total
  for (const [gender, templates] of [
    ['female', WOMEN_TEMPLATES],
    ['male', MEN_TEMPLATES],
  ]) {
    for (let pIdx = 0; pIdx < PLATFORMS_CYCLE.length; pIdx++) {
      const platform = PLATFORMS_CYCLE[pIdx];
      const pMeta = PLATFORM_META[platform];

      for (let tIdx = 0; tIdx < templates.length; tIdx++) {
        const tpl = templates[tIdx];
        const color = COLORS[(seq + pIdx + tIdx) % COLORS.length];
        const priceFactor = platform === 'meesho' ? 0.58 : platform === 'flipkart' ? 0.88 : platform === 'amazon' ? 0.94 : 1.0;
        const priceInr = Math.max(299, Math.round((tpl.basePrice * priceFactor) / 10) * 10 - 1);
        const mrpInr = Math.round((priceInr * 1.65) / 10) * 10 - 1;
        const fullTitle = `${color.name} ${tpl.title}`;
        const slug = slugify(`${tpl.brand}-${fullTitle}`);
        const rating = Number((4.0 + ((seq * 7) % 8) * 0.1).toFixed(1));

        items.push({
          externalId: `${gender[0]}-${platform.slice(0, 2)}-${String(seq).padStart(3, '0')}`,
          title: fullTitle,
          brand: tpl.brand,
          platform,
          gender,
          slot: tpl.slot,
          style: tpl.style,
          color: color.hex,
          pattern: tpl.pattern,
          priceInr,
          mrpInr,
          rating,
          commissionRate: pMeta.rate,
          fabric: tpl.fabric,
          productUrl: pMeta.url(slug, seq),
          imageUrl: null,
          sizeChartBrand: tpl.sizeChartBrand,
          isActive: true,
        });

        seq += 1;
      }
    }
  }

  return items;
}

export const SEED_CATALOG_ITEMS = buildCatalogItems();
