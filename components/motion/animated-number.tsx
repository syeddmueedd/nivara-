"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Counts up to `value` once it scrolls into view. This is a
 * `requestAnimationFrame` loop, not a CSS animation or transition — the
 * blanket `prefers-reduced-motion` rule in app/globals.css cannot reach it,
 * so this component checks `matchMedia` itself and jumps straight to the
 * final value (in one frame, not a loop) when the user has asked for less
 * motion. (This is exactly the distinction Phase 12's own regression test
 * suite exists to guard against: a JS-driven animation that bypasses the
 * CSS override.)
 *
 * State updates only ever happen inside a callback — `requestAnimationFrame`
 * or the `IntersectionObserver` handler — never as a direct statement in the
 * effect body, the same pattern `Reveal` and `AppSplash` already use.
 */
export function AnimatedNumber({
  value,
  durationMs = 900,
  className,
}: {
  value: number;
  durationMs?: number;
  className?: string;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const startedRef = useRef(false);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const raf = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(raf);
    }

    const node = spanRef.current;
    if (!node) return;

    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || startedRef.current) continue;
          startedRef.current = true;

          const start = performance.now();
          const tick = (now: number) => {
            const progress = Math.min((now - start) / durationMs, 1);
            // Cubic ease-out: fast start, gentle settle — never overshoots.
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(Math.round(value * eased));
            if (progress < 1) frame = requestAnimationFrame(tick);
          };
          frame = requestAnimationFrame(tick);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, durationMs]);

  return (
    <span ref={spanRef} className={className}>
      {display}
    </span>
  );
}
