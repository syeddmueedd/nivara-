import { RISK_META, type RiskLevel } from "@/lib/constants";
import { cn } from "@/lib/utils";

type RiskBadgeProps = {
  level: RiskLevel;
  /** Optional 0–100 score rendered next to the label. */
  score?: number;
  size?: "sm" | "md";
  className?: string;
};

/**
 * The single way NIVARA renders a risk state. Used by the priority queue,
 * incident detail, map popups and the landing page legend.
 */
export function RiskBadge({ level, score, size = "md", className }: RiskBadgeProps) {
  const meta = RISK_META[level];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm",
        meta.chip,
        className,
      )}
      title={meta.meaning}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          meta.dot,
          // A very slow breathing pulse — never a flash — is the one visual
          // cue reserved for critical risk, so it stands out in a long queue
          // without reading as an alarm. Silenced by the reduced-motion
          // blanket rule like every other animation in the app.
          level === "critical" && "nivara-critical-dot",
        )}
      />
      {meta.label}
      {typeof score === "number" && (
        <span className="font-mono font-normal tabular-nums">{Math.round(score)}</span>
      )}
      <span className="sr-only">risk. {meta.meaning}</span>
    </span>
  );
}
