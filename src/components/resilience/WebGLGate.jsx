import { useState } from 'react';
import { hasWebGL } from './webgl.js';

export default function WebGLGate({
  children,
  check = hasWebGL,
  onRetry,
}) {
  const [supported] = useState(() => check());

  if (supported) {
    return children;
  }

  return <WebGLFallback onRetry={onRetry} />;
}

export function WebGLFallback({ paused = false, onRetry }) {
  return (
    <div
      role="alert"
      className="flex h-full min-h-0 items-center justify-center overflow-y-auto bg-[#efeae1] p-3 text-center"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[#1a1917]">
          {paused ? '3D preview is paused' : '3D view is unavailable'}
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-[#6e6961]">
          {paused
            ? 'Your browser interrupted the graphics connection. The preview will resume if the connection recovers.'
            : 'Turn on hardware acceleration or open FitCheck in an up-to-date browser.'}
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-4 min-h-11 rounded-xl bg-[#1a1917] px-4 text-sm font-semibold text-white">
            Retry 3D preview
          </button>
        )}

        <p className="mt-3 text-xs leading-relaxed text-[#6e6961]">
          You can still browse the Catalog and use
          the Paste Link feature.
        </p>
      </div>
    </div>
  );
}
