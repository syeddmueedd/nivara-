import { LoadingShell, Skeleton } from "@/components/skeleton";

export default function IncidentDetailLoading() {
  return (
    <LoadingShell maxWidthClassName="max-w-4xl">
      <Skeleton className="h-4 w-24" />
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-2 h-7 w-72" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-slate-200 sm:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2 bg-white px-5 py-4">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-8 h-64 w-full" />
    </LoadingShell>
  );
}
