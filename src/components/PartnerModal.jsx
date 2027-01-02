import { useEffect, useId, useRef, useState } from 'react';
import { Eye, IndianRupee, RotateCcw, Settings2, TrendingUp, X } from 'lucide-react';
import { PLATFORMS } from '../types/schema';
import ModalSurface from './ModalSurface';

export default function PartnerModal({
  open,
  notification,
  config,
  clickLog,
  onSaveConfig,
  onClearLogs,
  onClose,
}) {
  const [tab, setTab] = useState('earnings'); // 'earnings' | 'settings'
  const [draft, setDraft] = useState(config);
  const modalId = useId();
  const commissionToggle = useRef(null);

  useEffect(() => {
    if (open) setDraft(config);
  }, [open, config]);

  if (!open) return null;

  const totalClicks = clickLog.length;
  const totalGross = clickLog.reduce((s, c) => s + (c.price || 0), 0);
  const estTotalCommission = clickLog.reduce((s, c) => s + (c.estCommission || 0), 0);

  // Quick monthly revenue projection at 4% conversion rate
  const projected10kClicks = Math.round(
    10000 * 0.04 * (totalClicks ? totalGross / totalClicks : 999) * 0.08
  );

  function handleTabKeys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let nextTab;
    switch (event.key) {
      case 'Home':
        nextTab = 'earnings';
        break;
      case 'End':
        nextTab = 'settings';
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        nextTab = tab === 'earnings' ? 'settings' : 'earnings';
        break;
      default:
        return;
    }

    event.preventDefault();
    setTab(nextTab);
    document.getElementById(`${modalId}-${nextTab}-tab`)?.focus();
  }

  const handleSave = (event) => {
    event.preventDefault();
    onSaveConfig(draft);
    onClose();
  };

  return (
    <ModalSurface
      labelledBy={`${modalId}-title`}
      className="partner-dialog flex items-center justify-center p-4"
      onDismiss={onClose}
    >
      <div
        className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ece6dc] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c45531]/12 text-[#c45531]">
              <TrendingUp aria-hidden="true" className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id={`${modalId}-title`} className="text-base font-bold text-[#1a1917]">
                Affiliate &amp; Partner Console
              </h2>
              <p className="text-[11px] text-[#7a7369]">
                Configure real tracking IDs &amp; monitor click-to-commission potential
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Partner Console"
            data-initial-focus
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#6e6961] hover:bg-[#f4efe7] hover:text-[#1a1917] cursor-pointer"
          >
            <X aria-hidden="true" className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Partner Console sections" onKeyDown={handleTabKeys} className="flex gap-1 border-b border-[#ece6dc] bg-[#faf7f2] px-5 pt-2">
          <button
            type="button"
            role="tab"
            id={`${modalId}-earnings-tab`}
            aria-selected={tab === 'earnings'}
            aria-controls={`${modalId}-earnings-panel`}
            tabIndex={tab === 'earnings' ? 0 : -1}
            onClick={() => setTab('earnings')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'earnings'
                ? 'border-[#c45531] text-[#1a1917]'
                : 'border-transparent text-[#7a7369] hover:text-[#1a1917]'
            }`}
          >
            <IndianRupee aria-hidden="true" className="h-3.5 w-3.5" />
            Clicks &amp; Commission Est.
          </button>
          <button
            type="button"
            role="tab"
            id={`${modalId}-settings-tab`}
            aria-selected={tab === 'settings'}
            aria-controls={`${modalId}-settings-panel`}
            tabIndex={tab === 'settings' ? 0 : -1}
            onClick={() => setTab('settings')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'settings'
                ? 'border-[#c45531] text-[#1a1917]'
                : 'border-transparent text-[#7a7369] hover:text-[#1a1917]'
            }`}
          >
            <Settings2 aria-hidden="true" className="h-3.5 w-3.5" />
            Affiliate IDs &amp; Deep-Links
          </button>
        </div>

        {/* Body */}
        <div role="tabpanel" id={`${modalId}-earnings-panel`} aria-labelledby={`${modalId}-earnings-tab`} tabIndex={0} hidden={tab !== 'earnings'} className="panel-scroll min-h-0 flex-1 overflow-y-auto p-5 focus-visible:-outline-offset-2 focus-visible:outline-2">
          {tab === 'earnings' && (
            <div className="space-y-5">
              {/* KPI cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#e5ded2] bg-[#faf7f2] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7a7369]">
                    Tracked Buy Clicks
                  </div>
                  <div className="mt-1 font-display text-2xl text-[#1a1917]">
                    {totalClicks}
                  </div>
                </div>
                <div className="rounded-xl border border-[#e5ded2] bg-[#faf7f2] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7a7369]">
                    If All Converted
                  </div>
                  <div className="mt-1 font-display text-2xl text-[#c45531]">
                    ₹{estTotalCommission.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-xl border border-[#d5e0d9] bg-[#f0f5f2] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#4a6b5b]">
                    At 10k Clicks (4% CVR)
                  </div>
                  <div className="mt-1 font-display text-2xl text-[#1a1917]">
                    ~₹{projected10kClicks.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Show commission overlay toggle */}
              <label className="flex items-center justify-between rounded-xl border border-[#e5ded2] bg-[#f8f4ed] px-4 py-3 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Eye aria-hidden="true" className="h-4 w-4 text-[#c45531]" />
                  <div>
                    <div id={`${modalId}-commission-label`} className="text-xs font-bold text-[#1a1917]">
                      Show commission estimates on product cards
                    </div>
                    <div id={`${modalId}-commission-help`} className="text-[11px] text-[#6e6961]">
                      Useful while testing your catalog margins (keep OFF for public shoppers).
                    </div>
                  </div>
                </div>
                <input
                  ref={commissionToggle}
                  type="checkbox"
                  aria-labelledby={`${modalId}-commission-label`}
                  aria-describedby={`${modalId}-commission-help`}
                  checked={config.showCommissionBadges}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDraft((prev) => ({ ...prev, showCommissionBadges: checked }));
                    onSaveConfig({ ...config, showCommissionBadges: checked });
                  }}
                  className="h-4 w-4 accent-[#c45531] cursor-pointer"
                />
              </label>

              {/* Recent Click Log */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6e6961]">
                    Recent Outbound Affiliate Clicks (Local Demo Log)
                  </h3>
                  {clickLog.length > 0 && (
                    <button
                      onClick={(event) => {
                        if (document.activeElement === event.currentTarget) commissionToggle.current?.focus();
                        onClearLogs();
                      }}
                      aria-label="Clear affiliate click log"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8a8277] hover:text-[#c45531] cursor-pointer"
                    >
                      <RotateCcw aria-hidden="true" className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {clickLog.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#dfd8cc] p-6 text-center text-xs text-[#7a7369]">
                      Click any &ldquo;Buy on Myntra / Amazon / Flipkart / Meesho&rdquo; button to log it here.
                    </div>
                  ) : (
                    clickLog.slice(0, 10).map((entry) => {
                      const p = PLATFORMS[entry.platform] || PLATFORMS.other;
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between rounded-xl border border-[#ece6dc] bg-[#faf7f2] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                                style={{ backgroundColor: p.bg, color: p.color }}
                              >
                                {p.name}
                              </span>
                              <span className="truncate font-semibold text-[#1a1917]">
                                {entry.title}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#7a7369]">
                              Size {entry.size ?? 'unavailable'} · {entry.price == null ? 'Price unavailable' : `₹${entry.price}`} · Rate ~{entry.commissionRate}%
                            </div>
                          </div>
                          <span className="ml-3 shrink-0 font-bold text-[#4a6b5b]">
                            {entry.estCommission == null ? 'Unavailable' : `+₹${entry.estCommission}`}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <div role="tabpanel" id={`${modalId}-settings-panel`} aria-labelledby={`${modalId}-settings-tab`} tabIndex={0} hidden={tab !== 'settings'} className="panel-scroll min-h-0 flex-1 overflow-y-auto p-5 focus-visible:-outline-offset-2 focus-visible:outline-2">
          {tab === 'settings' && (
            <form onSubmit={handleSave} className="space-y-4">
              <p className="rounded-xl bg-[#f4efe7] p-3 text-xs leading-relaxed text-[#5b554c]">
                Paste your real publisher IDs below. Every &ldquo;Buy&rdquo; button across the catalog and Paste-Link converter will automatically rewrite product URLs with these tracking IDs (stored locally in your browser).
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${modalId}-amazon-tag`} className="text-[11px] font-bold text-[#3f3a34]">
                    Amazon Associates Tag
                  </label>
                  <input
                    id={`${modalId}-amazon-tag`}
                    value={draft.amazonTag}
                    onChange={(e) => setDraft({ ...draft, amazonTag: e.target.value })}
                    placeholder="yourtag-21"
                    className="mt-1 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-mono text-[#1a1917] outline-none focus:border-[#c45531]"
                  />
                </div>

                <div>
                  <label htmlFor={`${modalId}-cuelinks-pid`} className="text-[11px] font-bold text-[#3f3a34]">
                    Cuelinks PID (Myntra &amp; more)
                  </label>
                  <input
                    id={`${modalId}-cuelinks-pid`}
                    value={draft.cuelinksPid}
                    onChange={(e) => setDraft({ ...draft, cuelinksPid: e.target.value })}
                    placeholder="123456"
                    className="mt-1 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-mono text-[#1a1917] outline-none focus:border-[#c45531]"
                  />
                </div>

                <div>
                  <label htmlFor={`${modalId}-admitad-code`} className="text-[11px] font-bold text-[#3f3a34]">
                    Admitad Campaign Code (Flipkart)
                  </label>
                  <input
                    id={`${modalId}-admitad-code`}
                    value={draft.admitadCode}
                    onChange={(e) => setDraft({ ...draft, admitadCode: e.target.value })}
                    placeholder="your-admitad-code"
                    className="mt-1 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-mono text-[#1a1917] outline-none focus:border-[#c45531]"
                  />
                </div>

                <div>
                  <label htmlFor={`${modalId}-meesho-id`} className="text-[11px] font-bold text-[#3f3a34]">
                    Meesho Creator / EarnKaro ID
                  </label>
                  <input
                    id={`${modalId}-meesho-id`}
                    value={draft.meeshoCreatorId}
                    onChange={(e) => setDraft({ ...draft, meeshoCreatorId: e.target.value })}
                    placeholder="creator-handle"
                    className="mt-1 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-mono text-[#1a1917] outline-none focus:border-[#c45531]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${modalId}-fallback-template`} className="text-[11px] font-bold text-[#3f3a34]">
                  Generic Fallback Template (other stores)
                </label>
                <input
                  id={`${modalId}-fallback-template`}
                  aria-describedby={`${modalId}-template-help`}
                  value={draft.customTemplate}
                  onChange={(e) => setDraft({ ...draft, customTemplate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#dfd8cc] bg-[#faf7f2] px-3 py-2 text-xs font-mono text-[#1a1917] outline-none focus:border-[#c45531]"
                />
                <span id={`${modalId}-template-help`} className="mt-1 block text-[10px] text-[#8a8277]">
                  Use <code className="font-mono">{'{url}'}</code> as placeholder for the destination URL.
                </span>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-[#e5ded2] bg-[#faf7f2] px-4 py-3 cursor-pointer">
                <div>
                  <div id={`${modalId}-deep-link-label`} className="text-xs font-bold text-[#1a1917]">
                    Prefer Mobile App Deep-Link Hints
                  </div>
                  <div id={`${modalId}-deep-link-help`} className="text-[11px] text-[#6e6961]">
                    Preserves attribution when shoppers open Myntra/Amazon/Meesho inside their app.
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-labelledby={`${modalId}-deep-link-label`}
                  aria-describedby={`${modalId}-deep-link-help`}
                  checked={draft.preferAppDeepLink}
                  onChange={(e) => setDraft({ ...draft, preferAppDeepLink: e.target.checked })}
                  className="h-4 w-4 accent-[#c45531] cursor-pointer"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#dfd8cc] px-4 py-2 text-xs font-semibold text-[#5b554c] hover:text-[#1a1917] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#c45531] px-5 py-2 text-xs font-bold text-white hover:bg-[#a64324] cursor-pointer"
                >
                  Save Tracking IDs
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      {notification && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1a1917] px-5 py-2.5 text-xs font-semibold text-[#fdfcfa] shadow-xl"
        >
          {notification}
        </div>
      )}
    </ModalSurface>
  );
}
