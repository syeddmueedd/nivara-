import { cn } from "@/lib/utils";

/**
 * The single loading-state primitive. Used by every route's `loading.tsx` so
 * a skeleton always reads as "this shape is coming", never as a stray grey
 * box — same discipline as RiskBadge being the one way to render a risk
 * state.
 *
 * `animate-pulse` is Tailwind's own utility; the reduced-motion override in
 * app/globals.css collapses it to a static block for anyone who has asked
 * their OS for less motion, so this never becomes the one un-silenceable
 * animation on the page.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse rounded-xl bg-slate-200", className)}
    />
  );
}

/**
 * Shared shell every `loading.tsx` renders inside: a static header-height bar
 * (the real `SiteHeader` is an async server component invoked by the page
 * itself, so it is part of what is loading — this stand-in stops the whole
 * viewport jumping when the real header mounts) and a `main` region marked
 * `aria-busy` so assistive tech announces "loading" once, rather than reading
 * a wall of skeleton blocks.
 */
export function LoadingShell({
  maxWidthClassName,
  children,
}: {
  /** Full Tailwind class, e.g. "max-w-3xl" — must match the real page's `main`. */
  maxWidthClassName: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div aria-hidden className="h-16 border-b border-slate-200 bg-white/80" />
      <main
        aria-busy="true"
        aria-live="polite"
        className={cn("mx-auto w-full flex-1 px-5 py-14", maxWidthClassName)}
      >
        <span className="sr-only">Loading…</span>
        {children}
      </main>
      <div aria-hidden className="mt-auto h-24 border-t border-slate-200 bg-slate-50" />
    </>
  );
}
