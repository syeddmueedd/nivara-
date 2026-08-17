/**
 * The wordmark glyph — a drain grate over a water line.
 *
 * Deliberately its own file with zero dependencies (no `lib/auth`, no
 * `next/headers`): `SiteHeader` is an async Server Component, but this mark
 * is also needed by things that must render on the client, such as
 * `app/error.tsx`. Importing a named export from `site-header.tsx` would
 * still pull that whole module — and its server-only imports — into a
 * client bundle, which is exactly the boundary violation this file avoids.
 */
export function NivaraMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden className={className}>
      <rect width="28" height="28" rx="8" className="fill-brand-600" />
      <path
        d="M8 10h12M8 14h12M8 18h12"
        stroke="white"
        strokeWidth="1.75"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M6.5 21.5c1.9 0 1.9-1.6 3.8-1.6s1.9 1.6 3.8 1.6 1.9-1.6 3.8-1.6 1.9 1.6 3.6 1.6"
        stroke="white"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
