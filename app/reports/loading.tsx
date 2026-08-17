import { LoadingShell, Skeleton } from "@/components/skeleton";

export default function MyReportsLoading() {
  return (
    <LoadingShell maxWidthClassName="max-w-3xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-32" />
      </div>
      <ul className="mt-8 space-y-3">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex gap-4 rounded-2xl border border-slate-200 p-4">
            <Skeleton className="size-20 shrink-0" />
            <div className="flex-1 space-y-2 py-1">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </li>
        ))}
      </ul>
    </LoadingShell>
  );
}
