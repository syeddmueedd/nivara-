import { RISK_LEVELS, RISK_META } from "@/lib/constants";
import type { DashboardStats } from "@/lib/incidents/dashboard-stats";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconClipboardList,
  IconXCircle,
} from "@/components/icons";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Reveal } from "@/components/motion/reveal";

/**
 * Overview stats: four numbers, then where the open incidents sit on risk.
 * Deliberately not a chart library — a stat tile row and a single labelled
 * proportional bar say everything a hackathon dashboard needs, using the same
 * risk tokens as everywhere else in the product (never a separate palette).
 */
export function DashboardStatsPanel({ stats }: { stats: DashboardStats }) {
  const tiles: {
    label: string;
    value: number;
    hint: string;
    icon: (props: { className?: string }) => React.ReactElement;
    tone: string;
  }[] = [
    {
      label: "Open incidents",
      value: stats.openCount,
      hint: "Awaiting or in progress",
      icon: IconClipboardList,
      tone: "bg-brand-50 text-brand-700",
    },
    {
      label: "High or critical, open",
      value: stats.urgentOpenCount,
      hint: "Needs attention first",
      icon: IconAlertTriangle,
      tone: "bg-risk-high-soft text-risk-high",
    },
    {
      label: "Resolved",
      value: stats.resolvedCount,
      hint: "Cleared and closed out",
      icon: IconCheckCircle,
      tone: "bg-risk-low-soft text-risk-low",
    },
    {
      label: "Rejected",
      value: stats.rejectedCount,
      hint: "Not a genuine incident",
      icon: IconXCircle,
      tone: "bg-slate-100 text-slate-600",
    },
  ];

  return (
    <div>
      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-sm shadow-slate-900/[0.03] sm:grid-cols-4">
        {tiles.map((tile, index) => (
          // The Reveal wrapper sits *inside* the grid cell, not around dt/dd —
          // it renders a <div>, and a <dl> grid cell here is already a <div>
          // (the grid item below), so this stays one level of div wrapping,
          // never a div sitting between the grid and dt/dd the way the fixed
          // regression above describes.
          <Reveal key={tile.label} mode="mount" index={index} staggerMs={60} className="bg-white px-5 py-4">
            {/* The icon lives inside <dt> itself, not a wrapping <div> around
                dt — a <dl> only permits dt/dd as direct children (optionally
                grouped by a div that contains ONLY dt-then-dd). A div wrapping
                dt alongside a non-dt sibling breaks that content model. */}
            <dt className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
              <span>{tile.label}</span>
              <span
                aria-hidden
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${tile.tone}`}
              >
                <tile.icon className="size-4" />
              </span>
            </dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
              <AnimatedNumber value={tile.value} />
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500">{tile.hint}</dd>
          </Reveal>
        ))}
      </dl>

      {stats.openCount > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Open incidents by risk level
          </p>

          <div
            className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full"
            role="img"
            aria-label={RISK_LEVELS.map(
              (level) => `${RISK_META[level].label}: ${stats.openByRiskLevel[level]}`,
            ).join(", ")}
          >
            {RISK_LEVELS.map((level, index) => {
              const count = stats.openByRiskLevel[level];
              if (count === 0) return null;
              const width = (count / stats.openCount) * 100;
              return (
                <span
                  key={level}
                  aria-hidden
                  className={`h-full ${RISK_META[level].bar} ${index > 0 ? "ml-0.5" : ""}`}
                  style={{ width: `${width}%` }}
                />
              );
            })}
          </div>

          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
            {RISK_LEVELS.map((level) => (
              <li key={level} className="flex items-center gap-1.5 text-xs text-slate-600">
                <span
                  aria-hidden
                  className={`size-2 rounded-full ${RISK_META[level].dot}`}
                />
                {RISK_META[level].label} · {stats.openByRiskLevel[level]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
