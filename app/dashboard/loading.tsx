import { LoadingShell, Skeleton } from "@/components/skeleton";

export default function DashboardLoading() {
  return (
    <LoadingShell maxWidthClassName="max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-3 h-4 w-80" />
        </div>
        <Skeleton className="h-10 w-48 rounded-xl" />
      </div>

      <section className="mt-10">
        <Skeleton className="h-4 w-24" />
        <div className="mt-3 grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-slate-200 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2 bg-white px-5 py-4">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-12" />
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-4 h-[420px] w-full sm:h-[540px]" />
      </section>

      <section className="mt-10">
        <Skeleton className="h-4 w-32" />
        <div className="mt-3 space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </section>
    </LoadingShell>
  );
}
