"use client";

import { useRef } from "react";
import Link from "next/link";

/**
 * The homepage's primary CTA only. A few pixels of cursor-following movement
 * on desktop hover, reset the instant the pointer leaves — never applied via
 * a continuous/looping animation, so `prefers-reduced-motion` users lose
 * nothing but a transition's duration (the blanket rule in globals.css still
 * collapses the reset transition to near-instant). Touch devices never fire
 * `mousemove`, so this is a no-op there — no separate touch handling needed.
 */
export function MagneticButton({
  href,
  children,
  className = "",
  strength = 8,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLAnchorElement>(null);

  function handleMove(event: React.MouseEvent<HTMLAnchorElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    el.style.transform = `translate(${(x / rect.width) * strength}px, ${(y / rect.height) * strength}px)`;
  }

  function handleLeave() {
    const el = ref.current;
    if (el) el.style.transform = "translate(0px, 0px)";
  }

  return (
    <Link
      ref={ref}
      href={href}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`inline-block transition-transform duration-200 ease-nivara ${className}`}
    >
      {children}
    </Link>
  );
}
