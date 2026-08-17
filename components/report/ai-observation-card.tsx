import { RiskBadge } from "@/components/risk-badge";
import { Reveal } from "@/components/motion/reveal";
import type { ReportObservation } from "@/lib/reports/queries";
import { RISK_LEVELS, type RiskLevel } from "@/lib/constants";

const SEVERITY_LABEL: Record<string, string> = {
  none: "None",
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
};

const WASTE_LABEL: Record<string, string> = {
  plastic: "Plastic",
  organic: "Organic",
  construction_debris: "Construction debris",
  sewage: "Sewage",
  silt: "Silt",
  mixed: "Mixed",
  other: "Other",
};

export function AiObservationCard({
  observation,
}: {
  observation: ReportObservation;
}) {
  if (observation.analysis_error) {
    return (
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
        <h2 className="text-sm font-semibold text-slate-900">AI image analysis</h2>
        <p className="mt-2 rounded-xl bg-risk-medium-soft px-4 py-3 text-sm text-risk-medium">
          {observation.analysis_error}
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Your report and photo are unaffected and still reach the authority
          queue — analysis simply did not add anything to them.
        </p>
      </div>
    );
  }

  const priority = observation.recommended_priority;
  const isKnownPriority = (RISK_LEVELS as readonly string[]).includes(priority ?? "");
  const confidencePct =
    observation.confidence !== null ? Math.round(observation.confidence * 100) : null;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">AI image analysis</h2>
          <p className="mt-1 text-xs text-slate-500">
            {observation.model ? `${observation.model} · ` : ""}
            {observation.analysed_at
              ? new Date(observation.analysed_at).toLocaleString()
              : "—"}
          </p>
        </div>
        {confidencePct !== null && (
          <div className="text-right">
            <p className="font-mono text-lg font-semibold tabular-nums text-slate-900">
              {confidencePct}%
            </p>
            <p className="text-xs text-slate-500">model confidence</p>
          </div>
        )}
      </div>

      <Reveal mode="mount" index={1} staggerMs={60}>
        <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fact label="Issue detected" value={yesNo(observation.waste_detected)} />
          <Fact
            label="Blockage severity"
            value={SEVERITY_LABEL[observation.blockage_severity ?? ""] ?? "—"}
          />
          <Fact
            label="Standing water"
            value={yesNo(observation.water_accumulation_visible)}
          />
          <Fact label="Drain visible" value={yesNo(observation.drain_visible)} />
        </dl>
      </Reveal>

      {observation.waste_types.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Waste identified
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {observation.waste_types.map((type) => (
              <li
                key={type}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {WASTE_LABEL[type] ?? type}
              </li>
            ))}
          </ul>
        </div>
      )}

      {observation.observations && (
        <p className="mt-5 text-sm leading-relaxed text-slate-700">
          {observation.observations}
        </p>
      )}

      {observation.recommended_action && (
        <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <span className="font-medium text-slate-900">Suggested work: </span>
          {observation.recommended_action}
        </p>
      )}

      {isKnownPriority && (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Model&apos;s suggestion
          </span>
          <RiskBadge level={priority as RiskLevel} size="sm" />
          <span className="text-xs text-slate-500">
            Advisory only — NIVARA&apos;s transparent risk engine sets the real
            priority.
          </span>
        </div>
      )}

      {observation.validation_notes.length > 0 && (
        <details className="mt-4 rounded-xl bg-amber-50 px-4 py-3">
          <summary className="cursor-pointer text-xs font-medium text-amber-900">
            NIVARA corrected {observation.validation_notes.length} value
            {observation.validation_notes.length === 1 ? "" : "s"} in the model
            output
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-amber-900/90">
            {observation.validation_notes.map((note) => (
              <li key={note}>· {note}</li>
            ))}
          </ul>
        </details>
      )}

      {observation.evidence_quality && (
        <p className="mt-4 text-xs text-slate-500">
          Photo quality judged{" "}
          <span className="font-medium">{observation.evidence_quality}</span>. These
          are observations from an image, not a site inspection.
        </p>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function yesNo(value: boolean | null): string {
  if (value === null) return "—";
  return value ? "Yes" : "No";
}
