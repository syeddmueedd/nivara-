import { cn } from "@/lib/utils";

/**
 * The one way NIVARA marks a record as demonstration data — a small pulsing
 * dot (CSS-only, silenced by the reduced-motion blanket rule) plus the word
 * "Demo data" spelled out, never colour alone. Used everywhere a simulated
 * incident or report needs to be visually unmistakable from a real one.
 */
export function SimulatedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200",
        className,
      )}
    >
      <span aria-hidden className="relative flex size-1.5">
        <span className="nivara-pulse-ring absolute inline-flex size-1.5 rounded-full bg-amber-400" />
        <span className="relative inline-flex size-1.5 rounded-full bg-amber-500" />
      </span>
      Demo data
    </span>
  );
}
