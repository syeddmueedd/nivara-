import { INCIDENT_STATUS_META, type IncidentStatus } from "@/lib/constants";
import type { IncidentAuditEntry } from "@/lib/incidents/queries";
import { Reveal } from "@/components/motion/reveal";

function statusLabel(value: string | null): string | null {
  if (!value) return null;
  const meta = INCIDENT_STATUS_META[value as IncidentStatus];
  return meta?.label ?? value;
}

/** A small solid dot in the destination status's own colour, or a neutral
 *  dot when there is no destination status to key off. Reuses the existing
 *  status-chip tokens — never a new palette just for the timeline. */
function dotToneFor(toStatus: string | null): string {
  if (!toStatus) return "bg-slate-400";
  const meta = INCIDENT_STATUS_META[toStatus as IncidentStatus];
  if (!meta) return "bg-slate-400";
  if (toStatus === "resolved") return "bg-risk-low";
  if (toStatus === "rejected") return "bg-slate-400";
  if (toStatus === "in_progress") return "bg-amber-500";
  if (toStatus === "assigned") return "bg-indigo-500";
  return "bg-brand-500";
}

/**
 * Purely presentational — every entry it renders already passed through
 * audit_log's RLS ("authority reads"), so an empty list here just means
 * either nothing has happened yet, or the viewer is a citizen.
 *
 * Rendered as a timeline: a continuous connecting line with a solid dot per
 * entry, most recent first (the query's own order — this component never
 * re-sorts). The dot's colour previews the status it moved *to*, so the shape
 * of an incident's history is readable before reading a single word.
 */
export function AuditTrail({ entries }: { entries: IncidentAuditEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="mt-3 text-sm text-slate-500">
        No status changes recorded yet.
      </p>
    );
  }

  return (
    <ol className="mt-4 space-y-0">
      {entries.map((entry, index) => {
        const from = statusLabel(entry.fromStatus);
        const to = statusLabel(entry.toStatus);
        const isLast = index === entries.length - 1;
        return (
          <li key={entry.id} className="pb-5 last:pb-0">
            <Reveal
              mode="scroll"
              index={index}
              staggerMs={70}
              className="relative flex gap-3.5"
            >
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute left-[5px] top-3.5 bottom-0 w-px bg-slate-200"
                />
              )}
              <span
                aria-hidden
                className={`relative mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-white ${dotToneFor(entry.toStatus)}`}
              />
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-slate-900">
                  <span className="font-medium">{entry.actorName ?? "Someone"}</span>{" "}
                  {from && to ? (
                    <>
                      moved this from <span className="font-medium">{from}</span> to{" "}
                      <span className="font-medium">{to}</span>
                    </>
                  ) : (
                    "updated this incident"
                  )}
                </p>
                {entry.note && (
                  <p className="mt-0.5 text-slate-600">{entry.note}</p>
                )}
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {new Date(entry.createdAt).toLocaleString()}
                </p>
              </div>
            </Reveal>
          </li>
        );
      })}
    </ol>
  );
}
