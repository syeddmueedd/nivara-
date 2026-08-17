"use client";

const STEPS = [
  { key: "photo", label: "Photo" },
  { key: "location", label: "Location" },
  { key: "detail", label: "Details" },
  { key: "submit", label: "Submit" },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

/**
 * A purely informational progress strip — it never gates the form. Every
 * section below is already visible and fillable regardless of what this
 * shows; this only reflects state that already exists in `ReportForm`
 * (a photo picked, a location set, the submission in flight), so it adds
 * storytelling without changing how the form can be used or tabbed through.
 */
export function StepProgress({ current }: { current: StepKey }) {
  const currentIndex = STEPS.findIndex((step) => step.key === current);

  return (
    <ol className="flex items-center gap-2" aria-label="Report progress">
      {STEPS.map((step, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <li key={step.key} className="flex flex-1 items-center gap-2">
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition-colors duration-300 ease-nivara ${
                done
                  ? "bg-risk-low text-white"
                  : active
                    ? "bg-brand-700 text-white"
                    : "bg-slate-100 text-slate-600"
              }`}
              aria-hidden
            >
              {done ? "✓" : index + 1}
            </span>
            <span
              className={`hidden text-xs font-medium sm:inline ${
                active ? "text-slate-900" : done ? "text-slate-600" : "text-slate-500"
              }`}
            >
              {step.label}
            </span>
            {index < STEPS.length - 1 && (
              <span
                aria-hidden
                className={`h-px flex-1 transition-colors duration-300 ease-nivara ${
                  done ? "bg-risk-low" : "bg-slate-200"
                }`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
