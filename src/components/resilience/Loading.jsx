export function Spinner({
  label = 'Loading',
  percent = null,
}) {
  return (
    <div
      role="status"
      className="flex h-full min-h-40 flex-col items-center justify-center gap-3 p-4 text-center text-[#5b554c]"
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-4 border-[#c45531] border-t-transparent motion-reduce:animate-none"
      />

      <span className="text-sm font-semibold">
        {percent === null
          ? `${label}…`
          : `${label}… ${percent}%`}
      </span>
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
