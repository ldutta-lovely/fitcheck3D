import { Link2, LayoutGrid, Share2, Sparkles, TrendingUp, Box, UserRound } from 'lucide-react';

export default function TopBar({
  gender,
  onGenderChange,
  activeView,
  onViewChange,
  onShare,
  onOpenAccount,
  onOpenPartner,
  clickCount,
}) {
  const navItems = [
    { id: 'studio', label: '3D Studio', icon: Box },
    { id: 'catalog', label: 'Catalog', icon: LayoutGrid },
    { id: 'paste', label: 'Paste Link', icon: Link2 },
  ];

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#e5ded2] bg-[#fdfcfa]/90 px-3 backdrop-blur-md sm:px-4 lg:px-6">
      {/* Brand */}
      <button
        onClick={() => onViewChange('studio')}
        className="flex items-center gap-1.5 text-left group cursor-pointer sm:gap-2.5"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1a1917] text-[#fdfcfa] shadow-sm transition-transform group-hover:scale-105 sm:h-9 sm:w-9">
          <Sparkles aria-hidden="true" className="h-4.5 w-4.5" />
        </div>
        <div>
          <div className="font-display whitespace-nowrap text-base leading-none tracking-tight text-[#1a1917] min-[390px]:text-xl">
            FitCheck <span className="text-[#c45531]">3D</span>
          </div>
          <div className="mt-0.5 hidden whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7a7369] sm:block">
            Real-Body Try-On
          </div>
        </div>
      </button>

      {/* Center Nav */}
      <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 rounded-full border border-[#e5ded2] bg-[#f4efe7] p-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer lg:px-4 ${
                active
                  ? 'bg-[#1a1917] text-[#fdfcfa] shadow-sm'
                  : 'text-[#5b554c] hover:text-[#1a1917]'
              }`}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Right controls */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {/* Gender toggle */}
        <div className="flex items-center rounded-full border border-[#e5ded2] bg-[#f4efe7] p-0.5">
          {['female', 'male'].map((g) => {
            const active = gender === g;
            return (
              <button
                key={g}
                onClick={() => onGenderChange(g)}
                aria-pressed={active}
                className={`rounded-full px-2 py-1 text-xs font-semibold transition-all cursor-pointer sm:px-3 ${
                  active
                    ? 'bg-[#fdfcfa] text-[#1a1917] shadow-xs'
                    : 'text-[#6e6961] hover:text-[#1a1917]'
                }`}
              >
                {g === 'female' ? 'Women' : 'Men'}
              </button>
            );
          })}
        </div>

        <button
          onClick={onShare}
          aria-label="Share"
          title="Copy shareable link with your body & outfit"
          className="hidden sm:flex items-center gap-1.5 rounded-full border border-[#e5ded2] bg-[#fdfcfa] px-3 py-1.5 text-xs font-semibold text-[#1a1917] transition hover:border-[#1a1917] cursor-pointer"
        >
          <Share2 aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Share</span>
        </button>

        <button
          type="button"
          aria-label="Account"
          aria-haspopup="dialog"
          onClick={onOpenAccount}
          className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-[#e5ded2] bg-[#fdfcfa] text-xs font-semibold text-[#1a1917] hover:border-[#1a1917] sm:px-3"
        >
          <UserRound aria-hidden="true" className="h-4 w-4" />
          <span className="hidden lg:inline">Account</span>
        </button>

        <button
          onClick={onOpenPartner}
          aria-label="Partner Console"
          aria-haspopup="dialog"
          className="flex items-center gap-1.5 rounded-full border border-[#c45531]/30 bg-[#c45531]/8 px-3 py-1.5 text-xs font-semibold text-[#a64324] transition hover:bg-[#c45531]/15 cursor-pointer"
          title="Configure affiliate tags & view estimated commission earnings"
        >
          <TrendingUp aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Partner</span>
          {clickCount > 0 && (
            <span className="rounded-full bg-[#c45531] px-1.5 py-0.2 text-[10px] font-bold text-white">
              {clickCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
