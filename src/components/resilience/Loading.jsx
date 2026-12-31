export function Spinner({
  label = 'Loading',
  percent = null,
  compact = false,
}) {
  return (
    <div
      role="status"
      className={compact
        ? 'flex items-center gap-2 text-[#5b554c]'
        : 'flex h-full min-h-40 flex-col items-center justify-center gap-3 p-4 text-center text-[#5b554c]'}
    >
      <span
        aria-hidden="true"
        className={`${compact ? 'h-4 w-4 border-2' : 'h-8 w-8 border-4'} shrink-0 animate-spin rounded-full border-[#c45531] border-t-transparent motion-reduce:animate-none`}
      />

      <span className="text-sm font-semibold">
        {percent === null
          ? `${label}…`
          : `${label}… ${percent}%`}
      </span>
    </div>
  );
}

export function ViewLoadError({ heading, onBack }) {
  return (
    <div role="alert" className="mx-auto max-w-sm p-5 text-center">
      <h2 className="text-base font-bold text-[#1a1917]">{heading}</h2>
      <p className="mt-2 text-sm text-[#5b554c]">Check your connection and reload the page to try again.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-[#1a1917] px-4 text-sm font-semibold text-white">
          Reload page
        </button>
        {onBack && (
          <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#dfd8cc] bg-[#fdfcfa] px-4 text-sm font-semibold text-[#1a1917]">
            Back to fitting room
          </button>
        )}
      </div>
    </div>
  );
}

export function ViewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading view"
      className="p-4"
    >
      <span className="sr-only">Loading view</span>

      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {[0, 1, 2, 3].map((n) => (
          <div
            key={n}
            className="rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-3"
          >
            <div className="h-40 animate-pulse rounded-xl bg-[#e5ded2] motion-reduce:animate-none" />

            <div className="mt-3 h-3 w-3/4 animate-pulse rounded bg-[#e5ded2] motion-reduce:animate-none" />

            <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-[#e5ded2] motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
