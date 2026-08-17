"use client";

import { useEffect, useState } from "react";
import { NivaraMark } from "@/components/nivara-mark";
import { APP_NAME } from "@/lib/constants";

/**
 * A one-time, full-screen branding splash for the very first paint of a hard
 * page load. Mounted once in the root layout, which Next.js's App Router
 * keeps alive across client-side navigations — so this shows exactly once
 * per real page load, never on a route change, and never blocks routing.
 *
 * Hydration safety: the server and the very first client render both produce
 * `visible: true` (identical markup), so there is nothing for React to
 * reconcile differently. Only *after* hydration completes does an effect
 * flip the state to hidden, which is an ordinary post-mount state update —
 * the same pattern any spinner-that-then-shows-content uses, not a
 * server/client branch. Nothing here reads `window`/`document` during
 * render, and no timer or class name differs between server and client HTML.
 *
 * It disappears as soon as the app is actually interactive: one animation
 * frame after mount (giving the browser a chance to paint the real page
 * underneath), not after a fixed artificial delay. `prefers-reduced-motion`
 * removes the fade and the wordmark's pulse outright, per app/globals.css.
 */
export function AppSplash() {
  const [visible, setVisible] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Two rAF ticks: the first lets this component's own mount paint, the
    // second starts the fade only once that paint has actually happened —
    // avoids a same-frame class flip that some browsers coalesce away.
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(raf2);
    });

    // Fully unmount after the fade transition finishes, so the overlay never
    // lingers as an invisible-but-present hit-testable element.
    const removeTimer = setTimeout(() => setVisible(false), 420);

    return () => {
      cancelAnimationFrame(raf1);
      clearTimeout(removeTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`nivara-splash fixed inset-0 z-[999] flex flex-col items-center justify-center gap-4 bg-slate-950 transition-opacity duration-300 ease-out ${
        mounted ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="nivara-splash-mark rounded-2xl bg-white/5 p-4 ring-1 ring-inset ring-white/10">
        <NivaraMark className="size-10" />
      </div>
      <div className="flex flex-col items-center gap-2">
        <p className="text-sm font-medium tracking-wide text-slate-400">
          {APP_NAME}
        </p>
        <p className="text-xs text-slate-500">Mapping civic signals…</p>
        <span
          aria-hidden
          className="relative h-px w-24 overflow-hidden rounded-full bg-white/10"
        >
          <span className="nivara-signal-sweep absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-transparent via-brand-400 to-transparent" />
        </span>
      </div>
    </div>
  );
}
