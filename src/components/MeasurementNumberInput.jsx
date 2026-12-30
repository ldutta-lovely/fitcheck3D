import { useState } from 'react';

export default function MeasurementNumberInput({ id, className, label, value, min, max, onCommit }) {
  const [draft, setDraft] = useState(null);

  function commit() {
    if (draft === null) return;
    setDraft(null);

    const next = Number(draft);
    if (draft.trim() && Number.isFinite(next)) onCommit(next);
  }

  return (
    <input
      id={id}
      aria-label={label}
      type="number"
      inputMode="decimal"
      step="any"
      min={min}
      max={max}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      className={className}
    />
  );
}
