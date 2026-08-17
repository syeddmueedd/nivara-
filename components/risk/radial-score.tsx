"use client";

import { useEffect, useState } from "react";
import { RISK_MAX_SCORE, type RiskLevel } from "@/lib/constants";

const STROKE_CLASS: Record<RiskLevel, string> = {
  low: "text-risk-low",
  medium: "text-risk-medium",
  high: "text-risk-high",
  critical: "text-risk-critical",
};

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A ring that draws itself in on mount — the score and every number around
 * it are unchanged, this only changes how the existing total is presented.
 * The stroke draw is a CSS `stroke-dashoffset` transition, toggled by the
 * same hydration-safe mount pattern `Reveal` uses (hidden → shown only after
 * an effect runs), so it never fights the reduced-motion override.
 */
export function RadialScore({
  score,
  riskLevel,
}: {
  score: number;
  riskLevel: RiskLevel;
}) {
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const fraction = Math.max(0, Math.min(1, score / RISK_MAX_SCORE));
  const offset = filled ? CIRCUMFERENCE * (1 - fraction) : CIRCUMFERENCE;

  return (
    <div className="relative inline-flex size-[124px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth="9"
          className="stroke-slate-100"
        />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={`transition-[stroke-dashoffset] duration-[900ms] ease-nivara ${STROKE_CLASS[riskLevel]}`}
          stroke="currentColor"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
          {score}
        </span>
        <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
          / {RISK_MAX_SCORE}
        </span>
      </div>
    </div>
  );
}
