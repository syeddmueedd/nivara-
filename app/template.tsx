"use client";

import { useEffect, useState } from "react";

/**
 * `template.tsx` is the Next.js App Router's own mechanism for "run this on
 * every navigation" — unlike `layout.tsx` (which persists across route
 * changes, which is exactly why `AppSplash` lives there instead), a template
 * remounts on every navigation. That gives every page a brief, consistent
 * entrance without any router-event plumbing.
 *
 * `flex flex-1 flex-col` on the wrapper matters, not just decoration: `body`
 * (in app/layout.tsx) is `flex flex-col`, and every page relies on that
 * flex context so its `<main className="flex-1">` stretches to fill the
 * viewport and `<SiteFooter>`'s `mt-auto` sticks to the bottom. Inserting a
 * plain, non-flex `<div>` here would silently break that contract on every
 * page. This wrapper re-establishes the same flex column so nothing downstream
 * has to know it exists.
 *
 * Hydration-safe by the same pattern as `AppSplash`/`Reveal`: server and
 * first client render both draw the "entered" state's *opposite* — wait, no:
 * both draw the *hidden* state (opacity-0), and only an effect flips it after
 * mount, so there is nothing for React to reconcile differently.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className={`flex flex-1 flex-col transition-all duration-500 ease-nivara ${
        entered ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
      }`}
    >
      {children}
    </div>
  );
}
