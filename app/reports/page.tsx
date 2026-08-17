import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ReportStatusBadge } from "@/components/report/report-status-badge";
import { Reveal } from "@/components/motion/reveal";
import { IconArrowRight, IconClipboardList } from "@/components/icons";
import { requireSession } from "@/lib/auth";
import { listMyReports } from "@/lib/reports/queries";
import type { ReportStatus } from "@/lib/constants";
import { formatCoordinate } from "@/lib/reports/validation";

export const metadata: Metadata = { title: "My reports" };

export default async function MyReportsPage() {
  const session = await requireSession("/reports");
  const { reports, error } = await listMyReports();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-14">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            My reports
          </h1>
          <p className="text-sm text-slate-500">
            {session.profile.full_name || session.email}
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-8 rounded-2xl bg-risk-critical-soft px-5 py-4 text-sm text-risk-critical"
          >
            Could not load your reports right now. Please refresh in a moment.
          </p>
        )}

        {!error && reports.length === 0 && (
          <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-inset ring-slate-200">
              <IconClipboardList className="size-5" />
            </span>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              You have not filed a report yet
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
              When you spot a drain choked with waste, one photo is enough.
              NIVARA handles the rest.
            </p>
            <Link
              href="/report"
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
            >
              Report a blocked drain
            </Link>
          </div>
        )}

        {!error && reports.length > 0 && (
          <>
            <ul className="mt-8 space-y-3">
              {reports.map((report, index) => (
                <li key={report.id}>
                  <Reveal mode="scroll" index={index} staggerMs={60}>
                    <Link
                      href={`/reports/${report.id}`}
                      className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/30"
                    >
                      {report.imageUrl ? (
                        <Image
                          src={report.imageUrl}
                          alt=""
                          width={160}
                          height={160}
                          unoptimized
                          className="size-20 shrink-0 rounded-xl bg-slate-100 object-cover"
                        />
                      ) : (
                        <div className="flex size-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-600">
                          no image
                        </div>
                      )}

                      <div className="min-w-0 flex-1 transition-transform duration-200 ease-nivara group-hover:translate-x-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {report.description || report.address_text || "Drain report"}
                          </p>
                          <ReportStatusBadge
                            status={report.status as ReportStatus}
                            className="shrink-0"
                          />
                        </div>
                        <p className="mt-1.5 truncate text-xs text-slate-500">
                          {report.address_text ??
                            `${formatCoordinate(report.lat)}, ${formatCoordinate(report.lng)}`}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {new Date(report.created_at).toLocaleString()}
                        </p>
                      </div>

                      <IconArrowRight
                        aria-hidden
                        className="size-4 shrink-0 -translate-x-1 text-slate-300 opacity-0 transition-all duration-200 ease-nivara group-hover:translate-x-0 group-hover:opacity-100"
                      />
                    </Link>
                  </Reveal>
                </li>
              ))}
            </ul>

            <div className="mt-8 text-center">
              <Link
                href="/report"
                className="inline-flex items-center justify-center rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
              >
                Report another drain
              </Link>
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
