import { INCIDENT_STATUS_META, type IncidentStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function IncidentStatusBadge({
  status,
  className,
}: {
  status: IncidentStatus;
  className?: string;
}) {
  const meta = INCIDENT_STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        meta.chip,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
