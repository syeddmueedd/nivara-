"use client";

import { useEffect, useState } from "react";

/**
 * One risk-factor's track + fill, exactly as before — only the fill width now
 * animates from 0 on mount rather than appearing at its final width
 * instantly. Same hydration-safe mount pattern as `Reveal`/`RadialScore`:
 * server and first client render both draw a zero-width fill, so there is
 * nothing to reconcile at hydration.
 */
export function AnimatedFactorBar({
  trackPercent,
  fillPercent,
  index = 0,
}: {
  trackPercent: number;
  fillPercent: number;
  index?: number;
}) {
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const innerWidth = trackPercent === 0 ? 0 : (fillPercent / trackPercent) * 100;

  return (
    <div className="h-full rounded-full bg-slate-100" style={{ width: `${trackPercent}%` }}>
      <div
        className="h-full rounded-full bg-brand-600 transition-[width] duration-700 ease-nivara"
        style={{
          width: `${filled ? innerWidth : 0}%`,
          transitionDelay: `${Math.min(index * 80, 400)}ms`,
        }}
      />
    </div>
  );
}
