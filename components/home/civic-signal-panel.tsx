"use client";

import { useState } from "react";
import { RISK_META, type RiskLevel } from "@/lib/constants";
import { SimulatedBadge } from "@/components/simulated-badge";

export type SignalPoint = {
  id: string;
  riskLevel: RiskLevel;
  title: string;
  areaLabel: string | null;
  isSimulated: boolean;
};

const DOT_TONE: Record<RiskLevel, string> = {
  low: "bg-risk-low",
  medium: "bg-risk-medium",
  high: "bg-risk-high",
  critical: "bg-risk-critical",
};

const RING_TONE: Record<RiskLevel, string> = {
  low: "bg-risk-low/70",
  medium: "bg-risk-medium/70",
  high: "bg-risk-high/70",
  critical: "bg-risk-critical/70",
};

/**
 * Deterministic pseudo-position derived from each incident's stable id —
 * never `Math.random()`. The server render and the very first client render
 * compute the exact same layout, so there is nothing for React to reconcile
 * differently at hydration.
 */
function hashToUnit(seed: string, salt: number): number {
  let h = salt >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0;
  }
  return (h % 1000) / 1000;
}

/**
 * The hero's "live civic signal" visualization. Purely presentational — every
 * point is real, RLS-safe public incident data already served by
 * `listPublicIncidents()` (the same query `/map` uses), never invented. When
 * that query returns nothing (a genuinely quiet city, or this sandbox's
 * blocked Supabase egress), the caller passes a small labelled preview set
 * instead — `isLive` tells this component which caption to show, so the
 * panel is never dishonest about whether what it's drawing is real.
 */
export function CivicSignalPanel({
  points,
  totalCount,
  urgentCount,
  isLive,
}: {
  points: SignalPoint[];
  totalCount: number;
  urgentCount: number;
  isLive: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = points.find((point) => point.id === activeId) ?? null;
  const hasSimulated = points.some((point) => point.isSimulated);

  function clear(id: string) {
    setActiveId((current) => (current === id ? null : current));
  }

  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-5 shadow-2xl shadow-black/40 backdrop-blur-sm sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage:
            "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-300">
          <span aria-hidden className="relative flex size-2">
            <span className="nivara-pulse-ring absolute inline-flex size-2 rounded-full bg-brand-400" />
            <span className="relative inline-flex size-2 rounded-full bg-brand-400" />
          </span>
          {isLive ? "Live civic signals" : "Signal preview"}
        </span>
        {hasSimulated && (
          <SimulatedBadge className="bg-amber-400/10 text-amber-200 ring-amber-300/20" />
        )}
      </div>

      <div className="relative mt-5 h-56 w-full sm:h-64">
        {points.map((point, index) => {
          const left = 6 + hashToUnit(point.id, 1) * 88;
          const top = 10 + hashToUnit(point.id, 2) * 76;
          const isActive = point.id === activeId;
          const dimmed = activeId !== null && !isActive;
          return (
            <button
              key={point.id}
              type="button"
              onMouseEnter={() => setActiveId(point.id)}
              onMouseLeave={() => clear(point.id)}
              onFocus={() => setActiveId(point.id)}
              onBlur={() => clear(point.id)}
              className={`absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-opacity duration-300 ease-nivara ${
                dimmed ? "opacity-30" : "opacity-100"
              }`}
              style={{ left: `${left}%`, top: `${top}%` }}
              aria-label={`${RISK_META[point.riskLevel].label} risk signal${
                point.areaLabel ? `, ${point.areaLabel}` : ""
              }`}
            >
              <span
                aria-hidden
                className={`nivara-pulse-ring absolute inline-flex size-2.5 rounded-full ${RING_TONE[point.riskLevel]}`}
                style={{ animationDelay: `${(index % 6) * 0.4}s` }}
              />
              <span
                aria-hidden
                className={`relative inline-flex rounded-full ring-2 ring-slate-950 transition-transform duration-300 ease-nivara ${
                  DOT_TONE[point.riskLevel]
                } ${isActive ? "size-3.5" : "size-2.5"}`}
              />
            </button>
          );
        })}
      </div>

      <div
        aria-live="polite"
        className="relative mt-2 min-h-11 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs"
      >
        {active ? (
          <p className="text-slate-200">
            <span className="font-semibold text-white">
              {RISK_META[active.riskLevel].label} risk
            </span>
            {active.areaLabel ? ` · ${active.areaLabel}` : ""}
            {active.isSimulated ? " · demo record" : ""}
          </p>
        ) : (
          <p className="text-slate-400">
            {totalCount} incident{totalCount === 1 ? "" : "s"} tracked · {urgentCount} at high or
            critical risk right now
          </p>
        )}
      </div>
    </div>
  );
}
