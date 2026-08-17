import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ReportForm } from "@/components/report/report-form";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Report a drain" };

export default async function ReportPage() {
  const session = await requireSession("/report");

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-14">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          Report a blocked drain
        </h1>
        <p className="mt-3 text-slate-600">
          A photo and a location is all NIVARA needs. Three steps, under a minute.
        </p>

        <div className="mt-10">
          <ReportForm userId={session.userId} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
