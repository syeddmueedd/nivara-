import { RiskBadge } from "@/components/risk-badge";
import { RadialScore } from "@/components/risk/radial-score";
import { AnimatedFactorBar } from "@/components/risk/animated-factor-bar";
import { Reveal } from "@/components/motion/reveal";
import { RISK_MAX_SCORE, type RiskLevel } from "@/lib/constants";

/**
 * "Why did this incident score 74?"
 *
 * Form: a hero number for the headline, then one bar per factor. The bars encode
 * *magnitude*, not identity, so they are a single hue — the risk palette stays
 * reserved for the status badge and is never reused as a series colour.
 *
 * Each row is drawn on a 0–100 scale so two things are legible at once: how much
 * a factor *could* contribute (the track, sized to its weight) and how much it
 * *did* (the fill). A factor that maxed out and a factor that barely moved are
 * distinguishable at a glance without reading the numbers.
 *
 * Numbers and labels wear text tokens, never the mark colour.
 */

export type RiskBreakdownFactor = {
  factor_key: string;
  factor_label: string;
  raw_value: string | null;
  weight: number;
  points: number;
  explanation: string;
};

export function RiskBreakdown({
  totalScore,
  riskLevel,
  factors,
  aiRecommendedPriority = null,
  computedAt = null,
}: {
  totalScore: number;
  riskLevel: RiskLevel;
  factors: RiskBreakdownFactor[];
  aiRecommendedPriority?: RiskLevel | null;
  computedAt?: string | null;
}) {
  const awarded = factors.reduce((sum, f) => sum + f.points, 0);
  const disagrees =
    aiRecommendedPriority !== null && aiRecommendedPriority !== riskLevel;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Risk score</h2>
          <p className="mt-1 text-xs text-slate-500">
            Deterministic weighted scoring
            {computedAt ? ` · ${new Date(computedAt).toLocaleString()}` : ""}
          </p>
          <div className="mt-3">
            <RiskBadge level={riskLevel} />
          </div>
        </div>
        <RadialScore score={totalScore} riskLevel={riskLevel} />
      </div>

      <ol className="mt-6 space-y-4">
        {factors.map((factor, index) => {
          const trackPercent = (factor.weight / RISK_MAX_SCORE) * 100;
          const fillPercent = (factor.points / RISK_MAX_SCORE) * 100;
          return (
            // The <li> stays the direct child of <ol> — Reveal wraps its
            // *content*, not the <li> itself. An <ol> only permits <li>
            // (optionally with script/template) as direct children; wrapping
            // the <li> in Reveal's own element would break that, the same
            // class of content-model bug the dashboard's <dl> regression was.
            <li key={factor.factor_key}>
              <Reveal mode="scroll" index={index} staggerMs={60}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium text-slate-900">
                    {factor.factor_label}
                  </p>
                  <p className="shrink-0 font-mono text-xs tabular-nums text-slate-500">
                    {factor.points}
                    <span className="text-slate-500">/{factor.weight}</span>
                  </p>
                </div>

                {/* 0–100 scale. Track = the factor's ceiling, fill = what it earned. */}
                <div
                  className="mt-1.5 h-2 w-full"
                  role="img"
                  aria-label={`${factor.factor_label}: ${factor.points} of a possible ${factor.weight} points`}
                >
                  <AnimatedFactorBar
                    trackPercent={trackPercent}
                    fillPercent={fillPercent}
                    index={index}
                  />
                </div>

                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {factor.explanation}
                </p>
              </Reveal>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
        <p className="font-mono text-xs tabular-nums text-slate-500">
          {factors.map((f) => f.points).join(" + ")} = {awarded}
          {awarded !== totalScore && ` → clamped to ${totalScore}`}
        </p>

        {aiRecommendedPriority && (
          <p className="text-xs text-slate-500">
            The image model suggested{" "}
            <span className="font-medium text-slate-700">{aiRecommendedPriority}</span>
            {disagrees
              ? " — the engine disagreed. The score above is the one that ranks this incident."
              : " — the engine reached the same conclusion independently."}
          </p>
        )}

        <p className="text-xs text-slate-500">
          Prototype weights defined for this project, not an official municipal
          standard. Every figure here is reproducible from the stored scoring run.
        </p>
      </div>
    </section>
  );
}
