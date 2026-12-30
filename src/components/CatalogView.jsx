import { useState } from 'react';
import { ExternalLink, Search, Sparkles, Star } from 'lucide-react';
import { CATALOG_ITEMS } from '../data/catalog';
import { PLATFORMS } from '../types/schema';
import { cmToFeetInches, recommendSize } from '../utils/bodyMath';
import { buildAffiliateUrl } from '../utils/affiliate';

export default function CatalogView({
  gender,
  metrics,
  fitPref,
  partnerConfig,
  equippedIds,
  onTryItem,
  onAffiliateClick,
}) {
  const [platformFilter, setPlatformFilter] = useState('all');
  const [slotFilter, setSlotFilter] = useState('all');
  const [query, setQuery] = useState('');

  const items = CATALOG_ITEMS.filter((item) => {
    if (item.gender !== gender) return false;
    if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
    if (slotFilter !== 'all' && item.slot !== slotFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.fabric.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const slots =
    gender === 'female'
      ? [
          { id: 'all', label: 'All Styles' },
          { id: 'top', label: 'Tops & Kurtas' },
          { id: 'bottom', label: 'Bottoms' },
          { id: 'dress', label: 'Dresses & Sets' },
        ]
      : [
          { id: 'all', label: 'All Styles' },
          { id: 'top', label: 'Tops & Ethnic' },
          { id: 'bottom', label: 'Bottoms' },
        ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#e5ded2] pb-5 md:flex-row md:items-end">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c45531]">
            Curated Affiliate Feed · {gender === 'female' ? 'Women' : 'Men'}
          </div>
          <h1 className="mt-1 font-display text-3xl text-[#1a1917] sm:text-4xl">
            Every item pre-sized for your body
          </h1>
          <p className="mt-1 text-sm text-[#6e6961]">
            Showing live size recommendations for{' '}
            <strong className="text-[#1a1917]">
              {cmToFeetInches(metrics.heightCm).label} · {metrics.weightKg} kg · BMI {metrics.bmi}
            </strong>
            . Click any outfit to drape it on your 3D model.
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a8277]" />
          <input
            type="text"
            aria-label="Search catalog"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search kurta, jeans, linen..."
            className="w-full rounded-full border border-[#dfd8cc] bg-[#fdfcfa] py-2 pl-9 pr-4 text-xs font-medium text-[#1a1917] outline-none focus:border-[#c45531]"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
          {slots.map((s) => (
            <button
              key={s.id}
              onClick={() => setSlotFilter(s.id)}
              aria-pressed={slotFilter === s.id}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                slotFilter === s.id
                  ? 'bg-[#1a1917] text-white'
                  : 'border border-[#e5ded2] bg-[#fdfcfa] text-[#5b554c] hover:border-[#bfb5a4]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Filter by store" className="flex flex-wrap items-center gap-1.5">
          {['all', 'myntra', 'amazon', 'flipkart', 'meesho'].map((pid) => {
            const p = pid === 'all' ? null : PLATFORMS[pid];
            const active = platformFilter === pid;
            return (
              <button
                key={pid}
                onClick={() => setPlatformFilter(pid)}
                aria-pressed={active}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#c45531] text-white'
                    : 'border border-[#e5ded2] bg-[#faf7f2] text-[#5b554c] hover:border-[#c45531]/40'
                }`}
              >
                {p ? p.name : 'All Stores'}
              </button>
            );
          })}
        </div>
      </div>

      <p role="status" className="sr-only">
        {items.length} {items.length === 1 ? 'outfit' : 'outfits'} found.
      </p>

      {/* Grid */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const p = PLATFORMS[item.platform] || PLATFORMS.other;
          const rec = recommendSize(metrics, item.slot, fitPref, item.style);
          const aff = buildAffiliateUrl(item.url, item.platform, partnerConfig);
          const isEquipped = equippedIds.includes(item.id);
          const estEarn = Math.round((item.price * item.commissionRate) / 100);
          const discount = item.mrp ? Math.round(((item.mrp - item.price) / item.mrp) * 100) : 0;

          return (
            <article
              key={item.id}
              className={`group flex flex-col overflow-hidden rounded-2xl border bg-[#fdfcfa] transition hover:shadow-md ${
                isEquipped ? 'border-[#c45531] ring-1 ring-[#c45531]/30' : 'border-[#e5ded2]'
              }`}
            >
              {/* Visual swatch preview card */}
              <div
                className="relative flex h-44 items-center justify-center overflow-hidden p-6"
                style={{
                  background: `linear-gradient(145deg, ${item.color}24 0%, ${item.color}55 100%)`,
                }}
              >
                <div
                  className="flex h-24 w-20 items-center justify-center rounded-2xl border border-white/50 shadow-lg transition-transform duration-300 group-hover:scale-105"
                  style={{ backgroundColor: item.color }}
                >
                  <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1a1917]">
                    {item.style.replace('_', ' ')}
                  </span>
                </div>

                {/* Top badges */}
                <span
                  className="absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-xs"
                  style={{ backgroundColor: p.bg, color: p.color }}
                >
                  {p.name}
                </span>

                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#fdfcfa]/95 px-2.5 py-0.5 text-[10px] font-bold text-[#4a6b5b] shadow-xs">
                  <Sparkles aria-hidden="true" className="h-2.5 w-2.5" />
                  {rec.size ? `Est. size: ${rec.size}` : 'Check size chart'}
                </span>

                {partnerConfig.showCommissionBadges && (
                  <span className="absolute bottom-2.5 left-3 rounded-full bg-[#1a1917]/85 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Est. +{item.commissionRate}% (₹{estEarn})
                  </span>
                )}

                <span className="absolute bottom-2.5 right-3 inline-flex items-center gap-0.5 rounded-full bg-[#fdfcfa]/90 px-2 py-0.5 text-[10px] font-semibold text-[#1a1917]">
                  <Star aria-hidden="true" className="h-2.5 w-2.5 fill-[#d97706] text-[#d97706]" />
                  {item.rating}
                </span>
              </div>

              {/* Card Body */}
              <div className="flex flex-1 flex-col p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8a8277]">
                  {item.brand} · {item.fabric}
                </div>
                <h3 className="mt-1 text-sm font-bold leading-snug text-[#1a1917]">
                  {item.title}
                </h3>

                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-base font-bold text-[#1a1917]">
                    ₹{item.price.toLocaleString('en-IN')}
                  </span>
                  {item.mrp && (
                    <span className="text-xs text-[#8a8277] line-through">
                      ₹{item.mrp.toLocaleString('en-IN')}
                    </span>
                  )}
                  {discount > 0 && (
                    <span className="text-[11px] font-bold text-[#c45531]">
                      {discount}% off
                    </span>
                  )}
                </div>

                <div className="mt-4 flex gap-2 pt-2 border-t border-[#f0eae0]">
                  <button
                    onClick={() => onTryItem(item)}
                    aria-label={isEquipped ? `On Your Model: ${item.title}` : `Try on 3D Model: ${item.title}`}
                    className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                      isEquipped
                        ? 'bg-[#c45531] text-white'
                        : 'bg-[#1a1917] text-white hover:bg-[#33302c]'
                    }`}
                  >
                    {isEquipped ? 'On Your Model' : 'Try on 3D Model'}
                  </button>
                  <a
                    href={aff.url}
                    aria-label={`Buy ${item.title} on ${p.name} (opens in a new tab)`}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    onClick={() => onAffiliateClick(item, rec.size)}
                    className="inline-flex items-center justify-center rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-semibold text-[#1a1917] transition hover:border-[#1a1917]"
                    title={`Buy on ${p.name} (affiliate link)`}
                  >
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {items.length === 0 && (
        <div className="mt-12 rounded-2xl border border-dashed border-[#d8d0c3] bg-[#fdfcfa] p-10 text-center">
          <p className="text-sm font-semibold text-[#3f3a34]">
            No outfits match your current filters.
          </p>
          <button
            onClick={() => {
              setPlatformFilter('all');
              setSlotFilter('all');
              setQuery('');
            }}
            className="mt-3 rounded-full bg-[#1a1917] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      )}
    </div>
  );
}
