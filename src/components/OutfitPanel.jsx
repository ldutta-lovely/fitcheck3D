import { useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ExternalLink,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { COLOR_SWATCHES, FIT_OPTIONS, GARMENT_STYLES, PATTERNS, PLATFORMS } from '../types/schema';
import { recommendItemSize } from '../utils/bodyMath';
import { getItemPurchaseLink } from '../utils/affiliate';

function FitBar({ label, info }) {
  if (!info) return null;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px]">
        <span className="font-medium text-[#5b554c]">{label}</span>
        <span className="font-semibold text-[#1a1917]">{info.label}</span>
      </div>
      <div className="relative h-1.5 w-full rounded-full bg-[#e6dfd3]">
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#fdfcfa] bg-[#4a6b5b] shadow-xs transition-all duration-200"
          style={{ left: `${info.score}%` }}
        />
      </div>
    </div>
  );
}

function SizeChart({ chart, size }) {
  if (!chart) return <p className="mt-2 text-[11px] text-[#5b6961]">Generic size guide</p>;
  const columns = [['chest', 'Chest / Bust'], ['waist', 'Waist'], ['hip', 'Hip']]
    .filter(([region]) => chart.rows.some(row => row.ranges[region]));
  return (
    <details className="mt-2 rounded-lg border border-[#c8d8ce] bg-white/70 px-2.5 text-[11px] text-[#3f4f46]">
      <summary tabIndex={0} className="cursor-pointer py-2 font-semibold">{chart.brand} size chart</summary>
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="pb-1 text-left">Body measurements in cm</caption>
        <thead>
          <tr className="border-b border-[#c8d8ce]">
            <th scope="col" className="py-1">Size</th>
            {columns.map(([region, label]) => <th key={region} scope="col" className="py-1">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {chart.rows.map((row, index) => (
            <tr key={`${row.size}-${index}`} className={row.size === size ? 'bg-[#e5efe9] font-semibold' : ''}>
              <th scope="row" className="py-1">{row.size}</th>
              {columns.map(([region]) => (
                <td key={region}>{row.ranges[region]?.join('–') ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {chart.sourceUrl && (
        <a className="inline-block py-2 underline" href={chart.sourceUrl} target="_blank" rel="noopener noreferrer">
          Retailer size guide <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
    </details>
  );
}

export default function OutfitPanel({
  gender,
  metrics,
  sizeCharts,
  activeOutfitMode,
  topItem,
  bottomItem,
  dressItem,
  fitPref,
  partnerConfig,
  savedLooks,
  headerAction,
  onOutfitModeChange,
  onFitPrefChange,
  onCustomizeItem,
  onAffiliateClick,
  onSaveLook,
  onLoadLook,
  onDeleteLook,
  onBrowseCatalog,
  onOpenPaste,
}) {
  const [focusSlot, setFocusSlot] = useState('top'); // 'top' | 'bottom'
  const saveLookButton = useRef(null);

  const topRec = topItem ? recommendItemSize(metrics, topItem, fitPref, sizeCharts) : null;
  const bottomRec = bottomItem ? recommendItemSize(metrics, bottomItem, fitPref, sizeCharts) : null;
  const dressRec = dressItem ? recommendItemSize(metrics, dressItem, fitPref, sizeCharts) : null;

  const effectiveFocusSlot =
    activeOutfitMode === 'dress'
      ? 'dress'
      : focusSlot === 'bottom' && bottomRec
      ? 'bottom'
      : topRec
      ? 'top'
      : 'bottom';

  const focusItem =
    effectiveFocusSlot === 'dress'
      ? dressItem
      : effectiveFocusSlot === 'bottom'
      ? bottomItem
      : topItem;
  const activeRec =
    effectiveFocusSlot === 'dress'
      ? dressRec
      : effectiveFocusSlot === 'bottom'
      ? bottomRec
      : topRec;

  const activeItems =
    activeOutfitMode === 'dress' && dressItem
      ? [{ item: dressItem, rec: dressRec }]
      : [
          topItem ? { item: topItem, rec: topRec } : null,
          bottomItem ? { item: bottomItem, rec: bottomRec } : null,
        ].filter(Boolean);

  const pricedItems = activeItems.filter(({ item }) => Number.isFinite(item.price));
  const bundleTotal = pricedItems.reduce((sum, { item }) => sum + item.price, 0);
  const bundleCommission = pricedItems.reduce((sum, x) => {
    const p = PLATFORMS[x.item.platform] || PLATFORMS.other;
    return sum + Math.round((x.item.price * (x.item.commissionRate ?? p.defaultRate)) / 100);
  }, 0);

  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5ded2] bg-[#fdfcfa]/95 shadow-sm">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#ece6dc] px-4 py-3 max-lg:px-3 max-lg:py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <ShoppingBag aria-hidden="true" className="h-4 w-4 shrink-0 text-[#c45531]" />
          <h2 className="text-sm font-bold leading-tight tracking-tight text-[#1a1917]">Outfit &amp; Buy</h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {gender === 'female' && (
            <div className="flex rounded-lg border border-[#e5ded2] bg-[#f4efe7] p-0.5 text-[10px] font-semibold">
              <button
                onClick={() => onOutfitModeChange('separates')}
                aria-pressed={activeOutfitMode === 'separates'}
                className={`rounded-md px-2 py-0.5 cursor-pointer max-lg:min-h-11 ${
                  activeOutfitMode === 'separates'
                    ? 'bg-[#1a1917] text-white'
                    : 'text-[#6e6961]'
                }`}
              >
                Top+Bottom
              </button>
              <button
                onClick={() => onOutfitModeChange('dress')}
                aria-pressed={activeOutfitMode === 'dress'}
                className={`rounded-md px-2 py-0.5 cursor-pointer max-lg:min-h-11 ${
                  activeOutfitMode === 'dress'
                    ? 'bg-[#1a1917] text-white'
                    : 'text-[#6e6961]'
                }`}
              >
                Dress
              </button>
            </div>
          )}
          {headerAction}
        </div>
      </div>

      <div className="panel-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {/* RECOMMENDED SIZE HERO CARD */}
        {activeRec && focusItem && (
          <section aria-label="Size recommendation" className="rounded-xl border border-[#d5e0d9] bg-[#f0f5f2] p-3.5">
            {activeOutfitMode === 'separates' && topRec && bottomRec && (
              <div className="mb-2.5 flex rounded-lg border border-[#c8d8ce] bg-white/75 p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setFocusSlot('top')}
                  aria-pressed={effectiveFocusSlot === 'top'}
                  className={`flex-1 rounded-md py-1 transition cursor-pointer ${
                    effectiveFocusSlot === 'top'
                      ? 'bg-[#4a6b5b] text-white'
                      : 'text-[#4a6b5b] hover:bg-[#e5efe9]'
                  }`}
                >
                  Top: {topRec.size ?? 'No match'}
                </button>
                <button
                  type="button"
                  onClick={() => setFocusSlot('bottom')}
                  aria-pressed={effectiveFocusSlot === 'bottom'}
                  className={`flex-1 rounded-md py-1 transition cursor-pointer ${
                    effectiveFocusSlot === 'bottom'
                      ? 'bg-[#4a6b5b] text-white'
                      : 'text-[#4a6b5b] hover:bg-[#e5efe9]'
                  }`}
                >
                  Bottom: {bottomRec.size ?? 'No match'}
                </button>
              </div>
            )}

            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#4a6b5b]">
                  <Sparkles aria-hidden="true" className="h-3 w-3" />
                  Estimated Size
                </div>
                <div role="status" className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-3xl leading-none text-[#1a1917]">
                    {activeRec.size ?? 'No matching size'}
                  </span>
                  {activeRec.alternateSize && (
                    <span className="text-[11px] text-[#5b6961]">
                      or {activeRec.alternateSize}
                    </span>
                  )}
                </div>
              </div>
              {activeRec.status === 'out_of_range' && (
                <div className="shrink-0 rounded-full bg-[#4a6b5b] px-2.5 py-1 text-[10px] font-bold text-white">
                  Outside chart
                </div>
              )}
            </div>

            <SizeChart chart={activeRec.chart} size={activeRec.size} />

            <div className="mt-3 space-y-2">
              <FitBar label="Chest / Bust" info={activeRec.bars.chest} />
              <FitBar label="Waist" info={activeRec.bars.waist} />
              <FitBar label="Hip" info={activeRec.bars.hip} />
              <p className="text-[10px] text-[#6e6961]">Garment length unavailable</p>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1">
              {activeRec.reasons.slice(0, 2).map((r) => (
                <span
                  key={r}
                  className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium text-[#3f4f46]"
                >
                  <CheckCircle2 aria-hidden="true" className="h-2.5 w-2.5 text-[#4a6b5b]" />
                  {r}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* FIT PREFERENCE */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3f3a34]">Fit Preference</span>
            <span className="text-[10px] text-[#7a7369]">
              {FIT_OPTIONS.find((f) => f.id === fitPref)?.desc}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {FIT_OPTIONS.map((opt) => {
              const active = fitPref === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => onFitPrefChange(opt.id)}
                  aria-pressed={active}
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold transition cursor-pointer max-lg:min-h-11 ${
                    active
                      ? 'border-[#1a1917] bg-[#1a1917] text-white'
                      : 'border-[#e5ded2] bg-[#faf7f2] text-[#5b554c] hover:border-[#bfb5a4]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* ACTIVE GARMENTS & AFFILIATE BUY BUTTONS */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3f3a34]">
              On Model ({activeItems.length})
            </span>
            <button
              onClick={onOpenPaste}
              className="text-[11px] font-semibold text-[#c45531] hover:underline cursor-pointer"
            >
              + Paste URL
            </button>
          </div>

          {activeItems.map(({ item, rec }) => {
            const p = PLATFORMS[item.platform] || PLATFORMS.other;
            const aff = getItemPurchaseLink(item, partnerConfig);
            const rate = item.commissionRate ?? p.defaultRate;
            const estEarn = Number.isFinite(item.price) ? Math.round((item.price * rate) / 100) : null;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-[#e5ded2] bg-[#faf7f2] p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div
                      className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-black/10 shadow-inner"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
                          style={{ backgroundColor: p.bg, color: p.color }}
                        >
                          {p.name}
                        </span>
                        <span className="text-[10px] font-semibold text-[#6e6961]">
                          {rec?.size ? `Est. size ${rec.size}` : 'Check size chart'}
                        </span>
                      </div>
                      <h3 className="mt-0.5 truncate text-xs font-bold text-[#1a1917]">
                        {item.title}
                      </h3>
                      <div className="text-[11px] font-semibold text-[#3f3a34]">
                        {Number.isFinite(item.price) ? `₹${item.price.toLocaleString('en-IN')}` : 'Price unavailable'}
                        {item.mrp && (
                          <span className="ml-1.5 text-[10px] font-normal text-[#8a8277] line-through">
                            ₹{item.mrp.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick color swatches */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.slice(0, 8).map((sw) => (
                    <button
                      key={sw.hex}
                      onClick={() =>
                        onCustomizeItem(item.slot, { color: sw.hex, customImage: null })
                      }
                      aria-label={`${sw.name} for ${item.title}`}
                      aria-pressed={!item.customImage && item.color?.toLowerCase() === sw.hex.toLowerCase()}
                      title={item.customImage ? `Replace photo with ${sw.name}` : `Try ${sw.name}`}
                      className={`h-4.5 w-4.5 rounded-full border cursor-pointer transition-transform ${
                        !item.customImage && item.color?.toLowerCase() === sw.hex.toLowerCase()
                          ? 'scale-115 border-[#1a1917] ring-1 ring-[#1a1917]'
                          : 'border-black/15 hover:scale-110'
                      } ${item.customImage ? 'opacity-65 hover:opacity-100' : ''}`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                  {item.customImage && (
                    <button
                      type="button"
                      onClick={() => onCustomizeItem(item.slot, { customImage: null })}
                      className="ml-auto text-[10px] font-semibold text-[#c45531] hover:underline cursor-pointer"
                    >
                      Remove photo
                    </button>
                  )}
                </div>

                {/* Silhouette & Fabric/Pattern selectors */}
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={item.style || (GARMENT_STYLES[item.slot]?.[0]?.id ?? 'tshirt')}
                    onChange={(e) => onCustomizeItem(item.slot, { style: e.target.value })}
                    className="w-full min-w-0 rounded-lg border border-[#dfd8cc] bg-[#fdfcfa] px-2 py-1 text-[11px] font-medium text-[#3f3a34] outline-none cursor-pointer max-lg:min-h-11 max-lg:text-base"
                    aria-label={`Silhouette for ${item.title}`}
                    title="Change garment silhouette"
                  >
                    {(GARMENT_STYLES[item.slot] || [])
                      .filter((st) => !st.gender || st.gender === gender)
                      .map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                  </select>

                  <select
                    value={item.pattern || 'cotton'}
                    onChange={(e) => onCustomizeItem(item.slot, { pattern: e.target.value })}
                    className="w-full min-w-0 rounded-lg border border-[#dfd8cc] bg-[#fdfcfa] px-2 py-1 text-[11px] font-medium text-[#3f3a34] outline-none cursor-pointer max-lg:min-h-11 max-lg:text-base"
                    aria-label={`Fabric pattern for ${item.title}`}
                    title="Change fabric pattern"
                  >
                    {PATTERNS.map((pat) => (
                      <option key={pat.id} value={pat.id}>
                        {pat.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Primary Affiliate Buy Button */}
                <a
                  href={aff.url}
                  aria-label={`Buy on ${p.name}: ${item.title} (opens in a new tab)`}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  onClick={aff.tracked === false ? undefined : () => onAffiliateClick(item, rec?.size)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-95 max-lg:min-h-11"
                  style={{ backgroundColor: p.id === 'meesho' ? '#7e22ce' : p.id === 'amazon' ? '#d97706' : p.id === 'flipkart' ? '#2563eb' : '#1a1917' }}
                >
                  <span>Buy on {p.name}</span>
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                </a>

                {partnerConfig.showCommissionBadges && (
                  <div className="flex items-center justify-between rounded-md bg-[#fff7ed] px-2 py-1 text-[10px] font-medium text-[#9a3412]">
                    <span>{aff.method.split(' (')[0]}</span>
                    <span className="font-bold">
                      {estEarn === null ? 'Estimate unavailable' : `~${rate}% (₹${estEarn})`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* BUNDLE TOTAL & SAVE LOOK */}
        <section className="rounded-xl border border-[#e5ded2] bg-[#f4efe7] p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#5b554c]">{pricedItems.length < activeItems.length ? 'Known prices' : 'Complete Look Total'}</span>
            <span className="font-bold text-[#1a1917]">
              {pricedItems.length ? `₹${bundleTotal.toLocaleString('en-IN')}` : 'Unavailable'}
            </span>
          </div>
          {partnerConfig.showCommissionBadges && (
            <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-[#c45531]">
              <span>Est. Affiliate Commission</span>
              <span>{pricedItems.length ? `₹${bundleCommission.toLocaleString('en-IN')} / order` : 'Unavailable'}</span>
            </div>
          )}

          <div className="mt-2.5 flex gap-2">
            <button
              ref={saveLookButton}
              onClick={onSaveLook}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#1a1917]/20 bg-[#fdfcfa] py-2 text-xs font-semibold text-[#1a1917] transition hover:border-[#1a1917] cursor-pointer max-lg:min-h-11"
            >
              <Bookmark aria-hidden="true" className="h-3.5 w-3.5" />
              Save Look
            </button>
            <button
              onClick={onBrowseCatalog}
              className="flex-1 rounded-xl bg-[#1a1917] py-2 text-xs font-semibold text-white transition hover:bg-[#33302c] cursor-pointer max-lg:min-h-11"
            >
              Swap Pieces
            </button>
          </div>
        </section>

        {/* Affiliate Transparency Note */}
        <p className="text-[10px] leading-relaxed text-[#8a8277]">
          Affiliate disclosure: Buying through partner links may earn FitCheck 3D a small commission at zero extra cost to you. Demo catalog links use sample URLs.
        </p>

        {/* Saved Looks Strip */}
        {savedLooks.length > 0 && (
          <section className="space-y-1.5 border-t border-[#ece6dc] pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6e6961]">
              Saved Looks ({savedLooks.length})
            </div>
            <div className="space-y-1.5">
              {savedLooks.map((look) => (
                <div
                  key={look.id}
                  className="flex items-center justify-between rounded-lg border border-[#e5ded2] bg-[#faf7f2] px-2.5 py-1.5 text-[11px]"
                >
                  <button
                    onClick={() => onLoadLook(look)}
                    className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: look.swatch || '#1a1917' }}
                    />
                    <span className="min-w-0 text-[#1a1917]">
                      <span className="block truncate font-semibold hover:underline">{look.name}</span>
                      {look.pending && <span className="block text-[#6e6961]">Waiting to sync</span>}
                    </span>
                  </button>
                  <button
                    onClick={(event) => {
                      if (document.activeElement === event.currentTarget) saveLookButton.current?.focus();
                      onDeleteLook(look.id);
                    }}
                    aria-label={`Delete saved look ${look.name}`}
                    className="ml-2 text-[#9b9286] hover:text-[#c45531] cursor-pointer"
                    title="Delete saved look"
                  >
                    <Trash2 aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
