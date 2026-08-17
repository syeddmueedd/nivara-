import { LoadingShell, Skeleton } from "@/components/skeleton";

export default function MapLoading() {
  return (
    <LoadingShell maxWidthClassName="max-w-5xl">
      <Skeleton className="h-8 w-72" />
      <Skeleton className="mt-3 h-4 w-full max-w-2xl" />
      <Skeleton className="mt-8 h-[420px] w-full sm:h-[540px]" />
    </LoadingShell>
  );
}
