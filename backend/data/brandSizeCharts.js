/**
 * Normalized brand size charts (cm) for Day 6:
 * Levi's, H&M, Zara, Anouk, Libas, Roadster, Snitch + Standard FitCheck fallback.
 */

function expandChart(brand, gender, slot, rows, sourceUrl) {
  return rows.map((row) => ({
    brand,
    gender,
    slot,
    sizeLabel: row.size,
    chestMinCm: row.chest?.[0] ?? null,
    chestMaxCm: row.chest?.[1] ?? null,
    waistMinCm: row.waist?.[0] ?? null,
    waistMaxCm: row.waist?.[1] ?? null,
    hipMinCm: row.hip?.[0] ?? null,
    hipMaxCm: row.hip?.[1] ?? null,
    sourceUrl,
  }));
}

const F_TOPS_STANDARD = [
  { size: 'XS', chest: [79, 83], waist: [62, 66], hip: [87, 91] },
  { size: 'S', chest: [84, 88], waist: [67, 71], hip: [92, 96] },
  { size: 'M', chest: [89, 94], waist: [72, 77], hip: [97, 102] },
  { size: 'L', chest: [95, 100], waist: [78, 84], hip: [103, 108] },
  { size: 'XL', chest: [101, 108], waist: [85, 92], hip: [109, 116] },
  { size: '2XL', chest: [109, 116], waist: [93, 101], hip: [117, 124] },
];

const F_BOTTOMS_STANDARD = [
  { size: '26 (XS)', waist: [64, 68], hip: [88, 92] },
  { size: '28 (S)', waist: [69, 73], hip: [93, 97] },
  { size: '30 (M)', waist: [74, 79], hip: [98, 103] },
  { size: '32 (L)', waist: [80, 85], hip: [104, 109] },
  { size: '34 (XL)', waist: [86, 92], hip: [110, 116] },
  { size: '36 (2XL)', waist: [93, 100], hip: [117, 124] },
];

const M_TOPS_STANDARD = [
  { size: 'XS', chest: [86, 90], waist: [71, 75], hip: [87, 91] },
  { size: 'S', chest: [91, 96], waist: [76, 81], hip: [92, 96] },
  { size: 'M', chest: [97, 102], waist: [82, 87], hip: [97, 102] },
  { size: 'L', chest: [103, 108], waist: [88, 93], hip: [103, 108] },
  { size: 'XL', chest: [109, 115], waist: [94, 100], hip: [109, 115] },
  { size: '2XL', chest: [116, 123], waist: [101, 109], hip: [116, 123] },
];

const M_BOTTOMS_STANDARD = [
  { size: '28', waist: [70, 74], hip: [87, 91] },
  { size: '30', waist: [75, 79], hip: [92, 96] },
  { size: '32', waist: [80, 84], hip: [97, 101] },
  { size: '34', waist: [85, 90], hip: [102, 107] },
  { size: '36', waist: [91, 96], hip: [108, 113] },
  { size: '38', waist: [97, 103], hip: [114, 120] },
];

// Indian ethnic brands (Anouk / Libas) run slightly roomier in chest/hip ease
const F_ETHNIC_INDIAN = [
  { size: 'XS', chest: [81, 85], waist: [66, 70], hip: [89, 93] },
  { size: 'S', chest: [86, 90], waist: [71, 75], hip: [94, 98] },
  { size: 'M', chest: [91, 96], waist: [76, 81], hip: [99, 104] },
  { size: 'L', chest: [97, 102], waist: [82, 87], hip: [105, 110] },
  { size: 'XL', chest: [103, 109], waist: [88, 94], hip: [111, 117] },
  { size: '2XL', chest: [110, 117], waist: [95, 102], hip: [118, 125] },
];

// Zara runs ~2 cm slimmer on EU tailored cuts
const F_ZARA = [
  { size: 'XS', chest: [78, 82], waist: [60, 64], hip: [86, 90] },
  { size: 'S', chest: [83, 87], waist: [65, 69], hip: [91, 95] },
  { size: 'M', chest: [88, 92], waist: [70, 74], hip: [96, 100] },
  { size: 'L', chest: [93, 98], waist: [75, 80], hip: [101, 106] },
  { size: 'XL', chest: [99, 105], waist: [81, 87], hip: [107, 113] },
];

const M_ZARA = [
  { size: 'S', chest: [89, 93], waist: [74, 78], hip: [90, 94] },
  { size: 'M', chest: [94, 99], waist: [79, 84], hip: [95, 100] },
  { size: 'L', chest: [100, 105], waist: [85, 90], hip: [101, 106] },
  { size: 'XL', chest: [106, 112], waist: [91, 97], hip: [107, 113] },
];

export const BRAND_SIZE_CHARTS = [
  ...expandChart("Levi's", 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www.levi.in/size-guide'),
  ...expandChart("Levi's", 'female', 'top', F_TOPS_STANDARD, 'https://www.levi.in/size-guide'),
  ...expandChart("Levi's", 'male', 'bottom', M_BOTTOMS_STANDARD, 'https://www.levi.in/size-guide'),
  ...expandChart("Levi's", 'male', 'top', M_TOPS_STANDARD, 'https://www.levi.in/size-guide'),

  ...expandChart('H&M', 'female', 'top', F_TOPS_STANDARD, 'https://www2.hm.com/en_in/customer-service/sizeguide/ladies.html'),
  ...expandChart('H&M', 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www2.hm.com/en_in/customer-service/sizeguide/ladies.html'),
  ...expandChart('H&M', 'female', 'dress', F_TOPS_STANDARD, 'https://www2.hm.com/en_in/customer-service/sizeguide/ladies.html'),
  ...expandChart('H&M', 'male', 'top', M_TOPS_STANDARD, 'https://www2.hm.com/en_in/customer-service/sizeguide/men.html'),
  ...expandChart('H&M', 'male', 'bottom', M_BOTTOMS_STANDARD, 'https://www2.hm.com/en_in/customer-service/sizeguide/men.html'),

  ...expandChart('Zara', 'female', 'top', F_ZARA, 'https://www.zara.com/in/en/help-center/SizeGuide'),
  ...expandChart('Zara', 'female', 'dress', F_ZARA, 'https://www.zara.com/in/en/help-center/SizeGuide'),
  ...expandChart('Zara', 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www.zara.com/in/en/help-center/SizeGuide'),
  ...expandChart('Zara', 'male', 'top', M_ZARA, 'https://www.zara.com/in/en/help-center/SizeGuide'),
  ...expandChart('Zara', 'male', 'bottom', M_BOTTOMS_STANDARD, 'https://www.zara.com/in/en/help-center/SizeGuide'),

  ...expandChart('Anouk', 'female', 'top', F_ETHNIC_INDIAN, 'https://www.myntra.com/anouk'),
  ...expandChart('Anouk', 'female', 'dress', F_ETHNIC_INDIAN, 'https://www.myntra.com/anouk'),
  ...expandChart('Anouk', 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www.myntra.com/anouk'),
  ...expandChart('Anouk', 'male', 'top', M_TOPS_STANDARD, 'https://www.myntra.com/anouk'),

  ...expandChart('Libas', 'female', 'top', F_ETHNIC_INDIAN, 'https://www.libas.in/pages/size-guide'),
  ...expandChart('Libas', 'female', 'dress', F_ETHNIC_INDIAN, 'https://www.libas.in/pages/size-guide'),
  ...expandChart('Libas', 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www.libas.in/pages/size-guide'),

  ...expandChart('Roadster', 'female', 'top', F_TOPS_STANDARD, 'https://www.myntra.com/roadster'),
  ...expandChart('Roadster', 'female', 'bottom', F_BOTTOMS_STANDARD, 'https://www.myntra.com/roadster'),
  ...expandChart('Roadster', 'male', 'top', M_TOPS_STANDARD, 'https://www.myntra.com/roadster'),
  ...expandChart('Roadster', 'male', 'bottom', M_BOTTOMS_STANDARD, 'https://www.myntra.com/roadster'),

  ...expandChart('Snitch', 'male', 'top', M_TOPS_STANDARD, 'https://www.snitch.co.in/pages/size-guide'),
  ...expandChart('Snitch', 'male', 'bottom', M_BOTTOMS_STANDARD, 'https://www.snitch.co.in/pages/size-guide'),

  ...expandChart('Standard', 'female', 'top', F_TOPS_STANDARD, null),
  ...expandChart('Standard', 'female', 'dress', F_TOPS_STANDARD, null),
  ...expandChart('Standard', 'female', 'bottom', F_BOTTOMS_STANDARD, null),
  ...expandChart('Standard', 'male', 'top', M_TOPS_STANDARD, null),
  ...expandChart('Standard', 'male', 'bottom', M_BOTTOMS_STANDARD, null),
];
