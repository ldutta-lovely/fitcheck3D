import { useId, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Link2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { COLOR_SWATCHES, GARMENT_STYLES, PATTERNS, PLATFORMS } from '../types/schema';
import { buildAffiliateUrl, isValidProductUrl, parseProductUrl } from '../utils/affiliate';
import { recommendSize } from '../utils/bodyMath';

const SAMPLE_URLS = [
  {
    label: 'Myntra Oversized Tee',
    url: 'https://www.myntra.com/tshirts/snitch/men-black-oversized-cotton-t-shirt/2849201/buy',
  },
  {
    label: 'Meesho Festive Anarkali',
    url: 'https://www.meesho.com/women-maroon-printed-anarkali-kurti-gown/p/5x9k2p',
  },
  {
    label: 'Amazon Linen Shirt',
    url: 'https://www.amazon.in/Van-Heusen-Mens-White-Linen-Shirt/dp/B09EXAMPLE',
  },
  {
    label: 'Flipkart Indigo Jeans',
    url: 'https://www.flipkart.com/levis-straight-fit-blue-denim-jeans/p/itmexample99',
  },
];

function extractDominantGarmentColor(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        // Sample center crop where the garment sits (avoids studio wall edges)
        const { data } = ctx.getImageData(18, 16, 28, 34);
        const buckets = new Map();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 200) continue;
          // Ignore near-white / very bright grey studio backgrounds
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (min > 205 && max - min < 28) continue;
          // Ignore warm skin-tone pixels so we pick the dress/shirt color
          const isSkin = r > 145 && g > 95 && b > 65 && r > g && g > b && r - b > 35 && r - b < 115;
          if (isSkin) continue;
          // Quantize into 24-step buckets
          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const prev = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
          buckets.set(key, { count: prev.count + 1, r: prev.r + r, g: prev.g + g, b: prev.b + b });
        }
        let best = null;
        for (const entry of buckets.values()) {
          if (!best || entry.count > best.count) best = entry;
        }
        if (!best || best.count < 8) {
          resolve(null);
          return;
        }
        const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        resolve(`#${toHex(best.r / best.count)}${toHex(best.g / best.count)}${toHex(best.b / best.count)}`);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export default function PasteLinkView({
  gender,
  metrics,
  fitPref,
  partnerConfig,
  onApplyCustomItem,
  onAffiliateClick,
}) {
  const formId = useId();
  const [rawUrl, setRawUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [draft, setDraft] = useState(null);
  const [copied, setCopied] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [wrapAsPrint, setWrapAsPrint] = useState(false);

  const handleAnalyze = (urlOverride) => {
    const target = (urlOverride ?? rawUrl).trim();
    if (!target) {
      setUrlError('Paste a product URL from Myntra, Amazon, Flipkart, or Meesho.');
      return;
    }
    if (!isValidProductUrl(target)) {
      setUrlError('Please enter a valid web link (for example, https://www.myntra.com/...).');
      return;
    }
    setUrlError('');
    if (urlOverride) setRawUrl(urlOverride);
    const parsed = parseProductUrl(target, gender);
    setDraft(parsed);
    setPhotoPreview(null);
    setWrapAsPrint(false);
    setCopied(false);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      setPhotoPreview(dataUrl);
      const matchedHex = await extractDominantGarmentColor(dataUrl);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              color: matchedHex || prev.color,
              customImage: wrapAsPrint ? dataUrl : null,
            }
          : prev
      );
    };
    reader.readAsDataURL(file);
  };

  const copyLink = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const p = draft ? PLATFORMS[draft.platform] || PLATFORMS.other : null;
  const aff = draft ? buildAffiliateUrl(draft.url, draft.platform, partnerConfig) : null;
  const rec = draft ? recommendSize(metrics, draft.slot, fitPref, draft.style) : null;
  const estCommission = draft
    ? Math.round(((draft.price || 799) * (draft.commissionRate ?? p.defaultRate)) / 100)
    : 0;

  const availableStyles = draft
    ? (GARMENT_STYLES[draft.slot] || GARMENT_STYLES.top).filter(
        (s) => !s.gender || s.gender === draft.gender
      )
    : [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 lg:px-6">
      <div className="text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#c45531]/30 bg-[#c45531]/8 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a64324]">
          <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
          Affiliate Link Converter + 3D Preview
        </div>
        <h1 className="mt-3 font-display text-3xl text-[#1a1917] sm:text-4xl">
          Paste any shopping link to try it on
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-[#6e6961]">
          Supports Myntra, Amazon India, Flipkart, and Meesho. FitCheck automatically detects the outfit type, converts it into your tracked affiliate deep-link, and lets you drape it on your 3D body.
        </p>
      </div>

      {/* URL Input Bar */}
      <div className="mt-7 rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-3 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Link2 aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a8277]" />
            <input
              type="url"
              aria-label="Product URL"
              aria-invalid={Boolean(urlError)}
              aria-describedby={urlError ? `${formId}-url-error` : undefined}
              value={rawUrl}
              onChange={(e) => {
                setRawUrl(e.target.value);
                if (urlError) setUrlError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleAnalyze()}
              placeholder="https://www.myntra.com/kurtas/... or amazon.in / flipkart.com / meesho.com"
              className={`w-full rounded-xl border bg-[#faf7f2] py-3 pl-10 pr-4 text-sm text-[#1a1917] outline-none ${
                urlError ? 'border-[#c45531]' : 'border-[#e5ded2] focus:border-[#c45531]'
              }`}
            />
          </div>
          <button
            onClick={() => handleAnalyze()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1917] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#c45531] cursor-pointer"
          >
            <Wand2 aria-hidden="true" className="h-4 w-4" />
            Convert &amp; Preview
          </button>
        </div>

        {urlError && (
          <p id={`${formId}-url-error`} className="mt-2 px-1 text-xs font-medium text-[#c45531]" role="alert">
            {urlError}
          </p>
        )}

        {/* Sample quick-test links */}
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
          <span className="text-[11px] font-semibold text-[#8a8277]">Try a sample URL:</span>
          {SAMPLE_URLS.map((s) => (
            <button
              key={s.label}
              onClick={() => handleAnalyze(s.url)}
              className="rounded-full border border-[#e5ded2] bg-[#f4efe7] px-2.5 py-1 text-[11px] font-semibold text-[#3f3a34] transition hover:border-[#c45531] hover:text-[#c45531] cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Parsed Preview Card */}
      {draft && p && aff && (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-5">
          {/* Left: Garment configurator */}
          <div className="space-y-4 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-5 shadow-sm md:col-span-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                  style={{ backgroundColor: p.bg, color: p.color }}
                >
                  Detected: {p.name}
                </span>
                <input
                  aria-label="Product title"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="mt-2 w-full rounded-lg border border-transparent bg-transparent text-lg font-bold text-[#1a1917] outline-none hover:border-[#e5ded2] focus:border-[#c45531] focus:bg-[#faf7f2] px-1 -ml-1"
                />
              </div>
              <div className="shrink-0 rounded-xl bg-[#f0f5f2] px-3 py-1.5 text-center">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[#4a6b5b]">
                  Estimated Size
                </div>
                <div className="font-display text-xl text-[#1a1917]">{rec?.size ?? 'Check chart'}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor={`${formId}-category`} className="text-[11px] font-semibold text-[#6e6961]">Category</label>
                <select
                  id={`${formId}-category`}
                  value={draft.slot}
                  onChange={(e) => {
                    const nextSlot = e.target.value;
                    const validStyles = (GARMENT_STYLES[nextSlot] || GARMENT_STYLES.top).filter(
                      (s) => !s.gender || s.gender === draft.gender
                    );
                    const firstStyle = validStyles[0]?.id || 'tshirt';
                    setDraft({ ...draft, slot: nextSlot, style: firstStyle });
                  }}
                  className="mt-1 w-full rounded-lg border border-[#dfd8cc] bg-[#faf7f2] px-2.5 py-2 text-xs font-semibold text-[#1a1917]"
                >
                  <option value="top">Top / Kurta / Shirt</option>
                  <option value="bottom">Bottom / Jeans</option>
                  {draft.gender === 'female' && <option value="dress">Dress / Anarkali</option>}
                </select>
              </div>

              <div>
                <label htmlFor={`${formId}-silhouette`} className="text-[11px] font-semibold text-[#6e6961]">Silhouette</label>
                <select
                  id={`${formId}-silhouette`}
                  value={draft.style}
                  onChange={(e) => setDraft({ ...draft, style: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dfd8cc] bg-[#faf7f2] px-2.5 py-2 text-xs font-semibold text-[#1a1917]"
                >
                  {availableStyles.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${formId}-price`} className="text-[11px] font-semibold text-[#6e6961]">Est. Price (₹)</label>
                <input
                  type="number"
                  id={`${formId}-price`}
                  value={draft.price}
                  onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) || 0 })}
                  className="mt-1 w-full rounded-lg border border-[#dfd8cc] bg-[#faf7f2] px-2.5 py-2 text-xs font-bold text-[#1a1917]"
                />
              </div>
            </div>

            {/* Color & Pattern */}
            <div>
              <span id={`${formId}-color-heading`} className="text-[11px] font-semibold text-[#6e6961]">Color Match</span>
              <div role="group" aria-labelledby={`${formId}-color-heading`} className="mt-1.5 flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    onClick={() => setDraft({ ...draft, color: sw.hex })}
                    aria-label={sw.name}
                    aria-pressed={draft.color.toLowerCase() === sw.hex.toLowerCase()}
                    title={sw.name}
                    className={`h-6.5 w-6.5 rounded-full border cursor-pointer transition-transform ${
                      draft.color.toLowerCase() === sw.hex.toLowerCase()
                        ? 'scale-115 border-[#1a1917] ring-2 ring-[#1a1917]/40'
                        : 'border-black/15 hover:scale-105'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${formId}-pattern`} className="text-[11px] font-semibold text-[#6e6961]">Fabric Pattern</label>
                <select
                  id={`${formId}-pattern`}
                  value={draft.pattern}
                  onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dfd8cc] bg-[#faf7f2] px-2.5 py-2 text-xs font-semibold text-[#1a1917]"
                >
                  {PATTERNS.map((pat) => (
                    <option key={pat.id} value={pat.id}>
                      {pat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-[#6e6961]">
                  Match Product Photo Color
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  <label className="file-control flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#c8bfb0] bg-[#faf7f2] px-3 py-2 text-xs font-semibold text-[#5b554c] hover:border-[#c45531] hover:text-[#c45531]">
                    <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>{photoPreview ? 'Replace Photo' : 'Upload Photo'}</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                  </label>
                  {photoPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoPreview(null);
                        setWrapAsPrint(false);
                        setDraft((prev) => ({ ...prev, customImage: null }));
                      }}
                      className="rounded-lg border border-[#dfd8cc] bg-[#fdfcfa] px-2.5 py-2 text-[11px] font-semibold text-[#8a8277] hover:text-[#c45531] cursor-pointer"
                      aria-label="Remove uploaded photo"
                      title="Remove uploaded photo"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {photoPreview && (
                  <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-[#6e6961] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wrapAsPrint}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setWrapAsPrint(checked);
                        setDraft((prev) => ({
                          ...prev,
                          customImage: checked ? photoPreview : null,
                        }));
                      }}
                      className="accent-[#c45531]"
                    />
                    <span>Wrap raw image (only works for flat fabric swatches)</span>
                  </label>
                )}
              </div>
            </div>

            <button
              onClick={() => onApplyCustomItem(draft)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#c45531] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#a64324] cursor-pointer"
            >
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Put on My 3D Model
            </button>
          </div>

          {/* Right: Affiliate Deep-Link Output & Commission Breakdown */}
          <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-[#e5ded2] bg-[#f8f4ed] p-5 md:col-span-2">
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6e6961]">
                Generated Affiliate Link
              </div>
              <div className="rounded-xl border border-[#dfd8cc] bg-[#fdfcfa] p-3">
                <div className="text-[10px] font-bold text-[#4a6b5b]">{aff.method}</div>
                <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-[#5b554c]">
                  {aff.url}
                </p>
                <button
                  onClick={() => copyLink(aff.url)}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#dfd8cc] bg-[#faf7f2] py-1.5 text-[11px] font-semibold text-[#1a1917] hover:border-[#1a1917] cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check aria-hidden="true" className="h-3.5 w-3.5 text-[#4a6b5b]" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" className="h-3.5 w-3.5" /> Copy Affiliate Link
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-xl border border-[#e5ded2] bg-[#fdfcfa] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6e6961]">Platform</span>
                  <span className="font-bold text-[#1a1917]">{p.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6e6961]">Network Route</span>
                  <span className="font-semibold text-[#1a1917]">{p.network}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6e6961]">Typical Rate</span>
                  <span className="font-bold text-[#4a6b5b]">{draft.commissionRate}%</span>
                </div>
                <div className="flex justify-between border-t border-[#ece6dc] pt-2">
                  <span className="font-semibold text-[#3f3a34]">Est. Earning / Sale</span>
                  <span className="font-display text-lg text-[#c45531]">
                    ₹{estCommission}
                  </span>
                </div>
                <div className="text-[10px] text-[#8a8277]">
                  Validation hold: ~{p.validationDays} days (return window). App deep-linking:{' '}
                  <strong className="text-[#1a1917]">
                    {aff.appReady ? 'Enabled' : 'Web fallback'}
                  </strong>
                </div>
              </div>
            </div>

            <a
              href={aff.url}
              aria-label={`Test Link on ${p.name} (opens in a new tab)`}
              target="_blank"
              rel="noopener noreferrer sponsored"
              onClick={() => onAffiliateClick(draft, rec?.size)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1a1917] py-2.5 text-xs font-bold text-white transition hover:bg-[#33302c]"
            >
              Test Link on {p.name}
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
