/**
 * Day 12: Graceful slug-based garment classifier with confidence scoring.
 * Mirrors & hardens frontend URL parsing rules when retailers block bots.
 */

const SLUG_SKIP_SEGMENTS = new Set(['dp', 'gp', 'product', 'buy', 'p', 's', 'itm', 'apparel']);

function hasWord(text, pattern) {
  return new RegExp(`(?:^|[^a-z])(?:${pattern})(?:$|[^a-z])`, 'i').test(text);
}

export function extractTitleFromSlug(cleanUrl, platformName = 'Store') {
  try {
    const u = new URL(cleanUrl);
    const parts = u.pathname
      .split('/')
      .filter((seg) => seg && seg.length > 3 && !/^\d+$/.test(seg) && !SLUG_SKIP_SEGMENTS.has(seg.toLowerCase()));
    const best = parts.sort((a, b) => b.length - a.length)[0] || '';
    if (best) {
      const cleaned = best
        .replace(/[-_+]+/g, ' ')
        .replace(/\b(itm|pid|b0[a-z0-9]{8}|[a-z0-9]{10,})\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 7)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      if (cleaned.length >= 3) return cleaned;
    }
  } catch {
    // ignore
  }
  return `${platformName} Imported Outfit`;
}

export function inferGarmentFromText({ url, titleText = null, platform = 'other', fallbackGender = 'female' }) {
  let urlText = '';
  try {
    const u = new URL(url);
    urlText = decodeURIComponent(`${u.pathname} ${u.search}`).toLowerCase();
  } catch {
    urlText = String(url || '').toLowerCase();
  }

  const combinedText = `${titleText || ''} ${urlText}`.toLowerCase();
  const inferredFields = [];

  // Infer gender
  let gender = fallbackGender;
  if (
    hasWord(
      combinedText,
      'women|woman|female|ladies|girl|kurti|kurtis|saree|anarkali|palazzo|skirt|dress|crop|croptop|lehenga|blouse|leggings|jeggings|salwar|dupatta|camisole|choli|sharara'
    )
  ) {
    gender = 'female';
    inferredFields.push('gender');
  } else if (hasWord(combinedText, 'men|man|male|boys|mens')) {
    gender = 'male';
    inferredFields.push('gender');
  }

  let slot = 'top';
  let style = 'tshirt';
  let pattern = 'cotton';
  let color = '#4b6e8c';
  let matchedStyle = false;

  if (hasWord(combinedText, 'anarkali|gown|maxi|lehenga|sharara')) {
    slot = 'dress';
    style = 'anarkali';
    pattern = 'blockprint';
    color = '#8f3d2e';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'tube|strapless|bandeau') && hasWord(combinedText, 'dress|frock|mini|bodycon')) {
    slot = 'dress';
    style = 'tube_dress';
    pattern = 'cotton';
    color = '#23262c';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'mini|short') && hasWord(combinedText, 'dress|frock')) {
    slot = 'dress';
    style = 'mini_dress';
    pattern = 'cotton';
    color = '#d4a3a0';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'dress|frock|midi')) {
    slot = 'dress';
    style = 'midi_dress';
    pattern = 'floral';
    color = '#d4a3a0';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'palazzo|wide[-\\s]?leg|culotte|salwar|leggings|jeggings')) {
    slot = 'bottom';
    style = 'palazzo';
    pattern = 'linen';
    color = '#f4f1ea';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'skirt|skirts')) {
    slot = 'bottom';
    style = 'skirt';
    pattern = 'floral';
    color = '#6f4a68';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'jean|jeans|denim')) {
    slot = 'bottom';
    style = 'jeans';
    pattern = 'denim';
    color = '#4b6e8c';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'trouser|trousers|chino|chinos|pant|pants|formal')) {
    slot = 'bottom';
    style = 'trousers';
    pattern = 'linen';
    color = '#c8a97e';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'jogger|joggers|track|trackpant|trackpants')) {
    slot = 'bottom';
    style = 'joggers';
    pattern = 'cotton';
    color = '#23262c';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'shorts|hotpant|hotpants|bermuda')) {
    slot = 'bottom';
    style = 'shorts';
    pattern = 'cotton';
    color = '#4f6b58';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'kurta|kurtas|kurti|kurtis|tunic')) {
    slot = 'top';
    style = 'kurta';
    pattern = 'blockprint';
    color = '#b8862b';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'hoodie|hoodies|sweatshirt|sweatshirts')) {
    slot = 'top';
    style = 'hoodie';
    pattern = 'cotton';
    color = '#4f6b58';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'blazer|blazers|jacket|jackets|coat')) {
    slot = 'top';
    style = 'blazer';
    pattern = 'linen';
    color = '#1e3a5f';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'crop|croptop|blouse|camisole|choli')) {
    slot = 'top';
    style = 'croptop';
    pattern = 'cotton';
    color = '#8f3d2e';
    gender = 'female';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'shirt|shirts|oxford') && !hasWord(combinedText, 't[-\\s]?shirt|t[-\\s]?shirts|tee|tees')) {
    slot = 'top';
    style = 'shirt';
    pattern = 'linen';
    color = '#f4f1ea';
    matchedStyle = true;
  } else if (hasWord(combinedText, 'oversize|oversized|baggy|drop[-\\s]?shoulder')) {
    slot = 'top';
    style = 'oversized_tee';
    pattern = 'graphic';
    color = '#23262c';
    matchedStyle = true;
  } else if (hasWord(combinedText, 't[-\\s]?shirt|t[-\\s]?shirts|tee|tees|top|tops')) {
    slot = 'top';
    style = 'tshirt';
    pattern = 'cotton';
    matchedStyle = true;
  }

  if (matchedStyle) inferredFields.push('slot', 'style');

  // Color inference (whole-word only)
  let matchedColor = true;
  if (hasWord(combinedText, 'black|jet|charcoal')) color = '#23262c';
  else if (hasWord(combinedText, 'white|ivory|off[-\\s]?white|offwhite')) color = '#f4f1ea';
  else if (hasWord(combinedText, 'navy|midnight')) color = '#1e3a5f';
  else if (hasWord(combinedText, 'olive|green|sage|emerald|mint')) color = '#4f6b58';
  else if (hasWord(combinedText, 'red|maroon|rust|terracotta|burgundy|crimson')) color = '#8f3d2e';
  else if (hasWord(combinedText, 'pink|rose|blush|magenta|coral')) color = '#d4a3a0';
  else if (hasWord(combinedText, 'yellow|mustard|gold|marigold')) color = '#b8862b';
  else if (hasWord(combinedText, 'beige|khaki|cream|sand|tan|brown')) color = '#c8a97e';
  else if (hasWord(combinedText, 'blue|indigo|aqua|teal|sky')) color = '#4b6e8c';
  else if (hasWord(combinedText, 'purple|lavender|wine|plum|violet|lilac')) color = '#6f4a68';
  else if (hasWord(combinedText, 'grey|gray|slate|silver')) color = '#6b7280';
  else matchedColor = false;

  if (matchedColor) inferredFields.push('color');

  let matchedPattern = true;
  if (hasWord(combinedText, 'solid|plain')) pattern = 'cotton';
  else if (hasWord(combinedText, 'stripe|striped|stripes')) pattern = 'stripes';
  else if (hasWord(combinedText, 'check|checked|checks|plaid')) pattern = 'checks';
  else if (hasWord(combinedText, 'floral|flower|botanical')) pattern = 'floral';
  else if (hasWord(combinedText, 'block|ethnic|printed|print|bandhani|jaipuri')) pattern = 'blockprint';
  else if (hasWord(combinedText, 'linen')) pattern = 'linen';
  else if (hasWord(combinedText, 'denim|jeans')) pattern = 'denim';
  else matchedPattern = false;

  if (matchedPattern) inferredFields.push('pattern');

  const platformName = platform.charAt(0).toUpperCase() + platform.slice(1);
  const slugTitle = extractTitleFromSlug(url, platformName);
  if (!titleText) inferredFields.push('title');

  const KNOWN_BRANDS = [
    ["levi'?s", "Levi's"],
    ['h&m', 'H&M'],
    ['zara', 'Zara'],
    ['anouk', 'Anouk'],
    ['libas', 'Libas'],
    ['roadster', 'Roadster'],
    ['snitch', 'Snitch'],
    ['van\\s+heusen|van-heusen', 'Van Heusen'],
    ['tokyo\\s+talkies|tokyo-talkies', 'Tokyo Talkies'],
    ['berrylush', 'Berrylush'],
    ['sangria', 'Sangria'],
    ['bewakoof', 'Bewakoof'],
    ['hrx', 'HRX'],
    ['biba', 'Biba'],
    ['fabindia', 'Fabindia'],
    ['allen\\s+solly|allen-solly', 'Allen Solly'],
    ['rare\\s+rabbit|rare-rabbit', 'Rare Rabbit'],
    ['louis\\s+philippe|louis-philippe', 'Louis Philippe'],
    ['peter\\s+england|peter-england', 'Peter England'],
  ];
  let inferredBrand = null;
  for (const [rx, label] of KNOWN_BRANDS) {
    if (hasWord(combinedText, rx)) {
      inferredBrand = label;
      break;
    }
  }

  return {
    slugTitle,
    inferredBrand,
    gender,
    slot,
    style,
    color,
    pattern,
    matchedStyle,
    matchedColor,
    inferredFields,
  };
}
