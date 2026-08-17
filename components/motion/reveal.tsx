"use client";

import { useEffect, useRef, useState } from "react";

type RevealProps = {
  children: React.ReactNode;
  className?: string;
  /**
   * "scroll" (default) reveals once the element nears the viewport —
   * IntersectionObserver, unobserved after it fires once, so it never
   * re-triggers on scroll back up. "mount" reveals shortly after paint,
   * ignoring scroll position entirely — for above-the-fold content (the hero)
   * that should never wait on a scroll event that may never come.
   */
  mode?: "scroll" | "mount";
  /** Position in a staggered group — multiplied by `staggerMs` for this item's delay. */
  index?: number;
  staggerMs?: number;
  /** "rise" (default) fades up a few pixels; "scale" fades in from 96%; "fade" is opacity-only. */
  variant?: "rise" | "scale" | "fade";
  /**
   * "div" (default) for block-level use. "span" for phrasing-content contexts —
   * an `<h1>`'s content model only permits phrasing content, so a `<div>` per
   * headline line would be invalid HTML even though it renders fine visually
   * (the same class of bug the dashboard's `<dl>` regression was). Pass
   * `as="span"` there and let `className="block"` handle the visual stacking.
   */
  as?: "div" | "span";
};

/**
 * The one reveal-on-scroll/mount primitive used across the frontend
 * transformation pass — hero lines, trust cards, dashboard panels, incident
 * detail sections all wrap in this rather than each hand-rolling an
 * IntersectionObserver.
 *
 * Hydration safety follows the exact pattern `AppSplash` established: the
 * server render and the very first client render both produce the *hidden*
 * state, so there is nothing for React to reconcile differently. The reveal
 * itself only ever happens post-hydration, inside an effect — an ordinary
 * post-mount state update, never a server/client branch.
 *
 * Under `prefers-reduced-motion`, the blanket rule in app/globals.css
 * collapses `transition-duration` to ~0, so the reveal still happens (nothing
 * stays permanently hidden) — it just happens without a visible slide/fade.
 */
export function Reveal({
  children,
  className = "",
  mode = "scroll",
  index = 0,
  staggerMs = 70,
  variant = "rise",
  as = "div",
}: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (mode === "mount") {
      const raf = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(raf);
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode]);

  const hiddenTransform =
    variant === "scale" ? "scale-95" : variant === "fade" ? "" : "translate-y-3";

  const Tag = as;

  return (
    <Tag
      // Cast needed because `Tag` is a runtime-chosen "div" | "span": the two
      // ref types differ only in long-deprecated legacy DOM properties
      // (`align`, `noWrap`) that this component never touches.
      ref={ref as React.Ref<HTMLDivElement>}
      data-reveal
      className={`transition-all duration-500 ease-nivara ${
        shown ? "translate-y-0 scale-100 opacity-100" : `opacity-0 ${hiddenTransform}`
      } ${className}`}
      style={{ transitionDelay: `${Math.min(index * staggerMs, 480)}ms` }}
    >
      {children}
    </Tag>
  );
}
