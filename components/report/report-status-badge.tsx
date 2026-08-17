import { REPORT_STATUS_META, type ReportStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function ReportStatusBadge({
  status,
  className,
}: {
  status: ReportStatus;
  className?: string;
}) {
  const meta = REPORT_STATUS_META[status];
  return (
    <span
      title={meta.detail}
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
