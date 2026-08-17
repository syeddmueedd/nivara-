import { LoadingShell, Skeleton } from "@/components/skeleton";

export default function ReportDetailLoading() {
  return (
    <LoadingShell maxWidthClassName="max-w-3xl">
      <Skeleton className="h-4 w-24" />
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-2 h-4 w-52" />
      <Skeleton className="mt-6 h-72 w-full" />
      <div className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-slate-200 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-2 bg-white px-5 py-4">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-32" />
          </div>
        ))}
      </div>
    </LoadingShell>
  );
}
