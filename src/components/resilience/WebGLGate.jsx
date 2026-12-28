import { useState } from 'react';
import { hasWebGL } from './webgl.js';

export default function WebGLGate({
  children,
  check = hasWebGL,
}) {
  const [supported] = useState(() => check());

  if (supported) {
    return children;
  }

  return (
    <div
      role="alert"
      className="flex h-full min-h-60 flex-col items-center justify-center gap-4 bg-[#efeae1] p-6 text-center"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#dfd8cc] bg-[#fdfcfa] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[#1a1917]">
          3D view is unavailable
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-[#6e6961]">
          Turn on hardware acceleration or open FitCheck
          in an up-to-date browser.
        </p>

        <p className="mt-3 text-xs leading-relaxed text-[#6e6961]">
          You can still browse the Catalog and use
          the Paste Link feature.
        </p>
      </div>
    </div>
  );
}
