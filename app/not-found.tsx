import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = { title: "Page not found" };

/**
 * The global 404. Also what `notFound()` renders for a report/incident id
 * that does not exist or is not this viewer's to see — Row Level Security
 * makes those two cases indistinguishable on purpose (lib/reports/queries.ts,
 * lib/incidents/queries.ts), so this page never hints at which one happened.
 */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-20">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-brand-700">
            404 · Not found
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
            This page does not exist
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            The link may be out of date, or this report or incident is not
            one you have access to.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/reports"
              className="inline-flex items-center justify-center rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
            >
              Go to my reports
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-200"
            >
              Back to home
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
