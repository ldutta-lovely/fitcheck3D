import { useEffect, useId, useRef, useState } from 'react';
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
import { buildAffiliateUrl } from '../utils/affiliate';
import { recommendItemSize } from '../utils/bodyMath';
import { estimateProductPreview, fetchProductPreview, prepareProductUrl, productPhotoUrl } from '../utils/productPreview';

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

function ProductThumbnail({ url, title, color }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex min-h-35 items-center justify-center overflow-hidden rounded-xl bg-[#f4efe7] sm:w-40">
      {url && !failed ? (
        <img
          src={url} alt={`${title} product photo`} referrerPolicy="no-referrer"
          onError={() => setFailed(true)} className="h-40 w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 px-2 text-center text-xs text-[#6e6961]">
          <span aria-hidden="true" className="h-10 w-10 rounded-lg border border-black/10" style={{ backgroundColor: color }} />
          Product photo unavailable
        </div>
      )}
    </div>
  );
}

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
  sizeCharts,
  fitPref,
  partnerConfig,
  onApplyCustomItem,
  onAffiliateClick,
}) {
  const formId = useId();
  const [rawUrl, setRawUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [lookupError, setLookupError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [draft, setDraft] = useState(null);
  const [copied, setCopied] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [wrapAsPrint, setWrapAsPrint] = useState(false);
  const requestRef = useRef(null);
  const imageRevision = useRef(0);

  useEffect(() => () => {
    const request = requestRef.current;
    requestRef.current = null;
    request?.abort();
    imageRevision.current++;
  }, []);

  function clearPreview() {
    const request = requestRef.current;
    requestRef.current = null;
    request?.abort();
    imageRevision.current++;
    setLoading(false);
    setPreview(null);
    setDraft(null);
    setPhotoPreview(null);
    setWrapAsPrint(false);
    setCopied(false);
    setLookupError(null);
  }

  async function handleAnalyze(urlOverride, refresh = false) {
    clearPreview();
    const { url, error } = prepareProductUrl(urlOverride ?? rawUrl);
    if (error) {
      setUrlError(error);
      return;
    }
    setUrlError('');
    setRawUrl(url);
    const controller = new AbortController();
    requestRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 16000);
    setLoading(true);
    try {
      const next = await fetchProductPreview(url, gender, { signal: controller.signal, refresh });
      if (requestRef.current !== controller) return;
      setPreview(next);
      setDraft(next.item);
    } catch (failure) {
      if (requestRef.current !== controller) return;
      setLookupError({
        message: failure.status ? failure.message : 'The preview service couldn’t load this product. Try again.',
        canEstimate: !failure.status || failure.status >= 500,
      });
    } finally {
      window.clearTimeout(timeout);
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }

  function showUrlEstimate() {
    const { url } = prepareProductUrl(rawUrl);
    if (!url) return;
    clearPreview();
    const next = estimateProductPreview(url, gender);
    setPreview(next);
    setDraft(next.item);
  }

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    const revision = ++imageRevision.current;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      const matchedHex = await extractDominantGarmentColor(dataUrl);
      if (revision !== imageRevision.current) return;
      setPhotoPreview(dataUrl);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              color: matchedHex || prev.color,
              customImage: prev.customImage ? dataUrl : null,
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
  const rate = draft?.commissionRate ?? p?.defaultRate;
  const rec = draft?.gender === gender ? recommendItemSize(metrics, draft, fitPref, sizeCharts) : null;
  const estCommission = draft?.price != null && rate != null ? Math.round((draft.price * rate) / 100) : null;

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
          Paste a product link to try it on
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-[#6e6961]">
          Preview a product from Myntra, Amazon India, Flipkart, Meesho, or AJIO. Adjust its silhouette, color, and pattern before trying it on your 3D model.
        </p>
      </div>

      {/* URL Input Bar */}
      <div className="mt-7 rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-3 shadow-sm">
        <form noValidate className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void handleAnalyze(); }}>
          <div className="relative flex-1">
            <Link2 aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a8277]" />
            <input
              type="url"
              aria-label="Product URL"
              aria-invalid={Boolean(urlError)}
              aria-describedby={urlError ? `${formId}-url-error` : undefined}
              value={rawUrl}
              onChange={(e) => {
                clearPreview();
                setRawUrl(e.target.value);
                if (urlError) setUrlError('');
              }}
              placeholder="https://www.myntra.com/kurtas/…"
              className={`w-full rounded-xl border bg-[#faf7f2] py-3 pl-10 pr-4 text-base text-[#1a1917] outline-none ${
                urlError ? 'border-[#c45531]' : 'border-[#e5ded2] focus:border-[#c45531]'
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a1917] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#c45531] cursor-pointer"
          >
            <Wand2 aria-hidden="true" className="h-4 w-4" />
            {loading ? 'Looking up product…' : 'Convert & Preview'}
          </button>
        </form>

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
              type="button"
              onClick={() => handleAnalyze(s.url)}
              className="rounded-full border border-[#e5ded2] bg-[#f4efe7] px-2.5 py-1 text-[11px] font-semibold text-[#3f3a34] transition hover:border-[#c45531] hover:text-[#c45531] cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="mt-6 flex min-h-35 gap-4 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-5">
          <div aria-hidden="true" className="w-24 shrink-0 rounded-xl bg-[#f0ebe2] motion-safe:animate-pulse" />
          <p role="status" className="self-center text-sm text-[#6e6961]">Looking up retailer details…</p>
        </div>
      )}
      {lookupError && (
        <div className="mt-6 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-5">
          <p role="alert" className="text-sm font-semibold text-[#a64324]">{lookupError.message}</p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold text-[#1a1917]">
            <button type="button" onClick={() => handleAnalyze(undefined, true)} className="min-h-11 cursor-pointer underline">Retry lookup</button>
            {lookupError.canEstimate && (
              <button type="button" onClick={showUrlEstimate} className="min-h-11 cursor-pointer underline">Use URL estimate</button>
            )}
          </div>
        </div>
      )}

      {preview && draft && (
        <section aria-label="Product preview" className="mt-6 grid gap-4 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-4 shadow-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5">
          <ProductThumbnail key={preview.item.thumbnailUrl} url={productPhotoUrl(preview.item.thumbnailUrl)} title={preview.item.title} color={draft.color} />
          <div className="min-w-0 self-center">
            <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ backgroundColor: p.bg, color: p.color }}>
              {p.name}
            </span>
            <input
              aria-label="Product title" value={draft.title} maxLength={160}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-1 -ml-1 text-lg font-bold text-[#1a1917] hover:border-[#e5ded2] focus:border-[#c45531] focus:bg-[#faf7f2]"
            />
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#3f3a34]">
              <div><dt className="text-xs text-[#6e6961]">Brand</dt><dd className="font-semibold">
                {preview.item.brand ?? (preview.inferredBrand ? `${preview.inferredBrand} (inferred)` : 'Brand unavailable')}
              </dd></div>
              <div><dt className="text-xs text-[#6e6961]">Retailer price</dt><dd className="font-semibold">
                {preview.item.price === null ? 'Price unavailable' : `₹${preview.item.price.toLocaleString('en-IN')}`}
              </dd></div>
              <div><dt className="text-xs text-[#6e6961]">Estimated size</dt><dd className="font-semibold">
                {draft.gender !== gender ? `Uses ${draft.gender === 'female' ? 'women’s' : 'men’s'} avatar` : rec?.size ?? 'Check size chart'}
              </dd></div>
            </dl>
            <p role="status" className="mt-3 text-xs text-[#6e6961]">
              {preview.source === 'slug_fallback' ? 'Product details estimated from the link.'
                : preview.source === 'hybrid' ? 'Some retailer details are unavailable.' : 'Product details from the retailer.'}
              {preview.titleInferred && preview.source !== 'slug_fallback' && ' Title estimated from the link.'}
            </p>
            {preview.source !== 'live_metadata' && (
              <button type="button" onClick={() => handleAnalyze(undefined, true)} className="mt-1 min-h-9 cursor-pointer text-xs font-semibold text-[#a64324] underline">
                Retry retailer lookup
              </button>
            )}
          </div>
        </section>
      )}

      {/* Parsed Preview Card */}
      {draft && p && aff && (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-5">
          {/* Left: Garment configurator */}
          <div className="space-y-4 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-5 shadow-sm md:col-span-3">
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
                <label htmlFor={`${formId}-price`} className="text-[11px] font-semibold text-[#6e6961]">Price for this look (₹)</label>
                <input
                  type="number"
                  id={`${formId}-price`}
                  min={0}
                  step="0.01"
                  placeholder="Optional"
                  value={draft.price ?? ''}
                  onChange={(e) => {
                    const value = e.target.valueAsNumber;
                    setDraft({ ...draft, price: Number.isFinite(value) && value >= 0 ? value : null });
                  }}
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
                        imageRevision.current++;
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
              onClick={() => onApplyCustomItem({ ...draft, title: draft.title.trim() || preview.item.title })}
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
                  <span className="font-bold text-[#4a6b5b]">{rate == null ? 'Unavailable' : `${rate}%`}</span>
                </div>
                <div className="flex justify-between border-t border-[#ece6dc] pt-2">
                  <span className="font-semibold text-[#3f3a34]">Est. Earning / Sale</span>
                  <span className="font-display text-lg text-[#c45531]">
                    {estCommission === null ? 'Unavailable' : `₹${estCommission.toLocaleString('en-IN')}`}
                  </span>
                </div>
                <div className="text-[10px] text-[#8a8277]">
                  {p.validationDays && `Validation hold: ~${p.validationDays} days (return window). `}
                  App deep-linking:{' '}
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
