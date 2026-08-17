import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ReportStatusBadge } from "@/components/report/report-status-badge";
import { AnalysisPanel } from "@/components/report/analysis-panel";
import { AiObservationCard } from "@/components/report/ai-observation-card";
import { requireSession } from "@/lib/auth";
import { getReport } from "@/lib/reports/queries";
import { REPORT_STATUS_META, type ReportStatus } from "@/lib/constants";
import { formatCoordinate } from "@/lib/reports/validation";

export const metadata: Metadata = { title: "Report detail" };

export default async function ReportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  await requireSession("/reports");
  const [{ id }, query] = await Promise.all([params, searchParams]);

  const report = await getReport(id);

  // Row Level Security makes "does not exist" and "not yours" indistinguishable,
  // which is exactly what we want: probing ids reveals nothing.
  if (!report) notFound();

  const status = report.status as ReportStatus;
  const justSubmitted = query.new === "1";

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-14">
        <Link
          href="/reports"
          className="text-sm font-medium text-brand-700 hover:text-brand-800"
        >
          ← All my reports
        </Link>

        {justSubmitted && (
          <div
            role="status"
            className="mt-6 rounded-2xl bg-risk-low-soft px-5 py-4"
          >
            <p className="text-sm font-semibold text-risk-low">
              Report received
            </p>
            <p className="mt-1 text-sm text-risk-low/90">
              Your photo is stored privately and the report is queued for
              analysis. You can close this page — nothing else is needed from you.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {report.description || report.address_text || "Drain report"}
          </h1>
          <ReportStatusBadge status={status} />
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Filed {new Date(report.created_at).toLocaleString()} · reference{" "}
          <span className="font-mono text-xs">{report.id.slice(0, 8)}</span>
        </p>

        {report.imageUrl ? (
          <Image
            src={report.imageUrl}
            alt="Photo submitted with this report"
            width={1600}
            height={1200}
            unoptimized
            className="mt-6 w-full rounded-2xl border border-slate-200 bg-slate-100 object-cover"
          />
        ) : (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">
            The photo could not be loaded. Its private link may have expired —
            refresh the page.
          </p>
        )}

        <dl className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-2">
          <Detail label="Status">
            {REPORT_STATUS_META[status].detail}
          </Detail>
          <Detail label="Location">
            <span className="font-mono text-xs">
              {formatCoordinate(report.lat)}, {formatCoordinate(report.lng)}
            </span>
            {report.accuracy_m !== null && (
              <span className="text-slate-500"> · ±{Math.round(report.accuracy_m)} m</span>
            )}
          </Detail>
          <Detail label="Landmark">
            {report.address_text ?? (
              <span className="text-slate-500">Not provided</span>
            )}
          </Detail>
          <Detail label="Ward">
            {report.area ? (
              `${report.area.name}, ${report.area.city}`
            ) : (
              <span className="text-slate-500">Not matched to a ward yet</span>
            )}
          </Detail>
        </dl>

        {report.description && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              What you described
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {report.description}
            </p>
          </div>
        )}

        <AnalysisPanel
          reportId={report.id}
          status={status}
          hasIncident={report.incidentId !== null}
        />

        {report.incidentId && (
          <Link
            href={`/incidents/${report.incidentId}`}
            className="mt-6 flex items-center justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-50/50 px-5 py-4 transition-colors hover:bg-brand-50"
          >
            <span>
              <span className="block text-sm font-semibold text-slate-900">
                Part of incident {report.incidentReference ?? ""}
              </span>
              <span className="mt-0.5 block text-sm text-slate-600">
                See the risk score, why it was ranked that way, and every report
                merged into it.
              </span>
            </span>
            <span aria-hidden className="shrink-0 text-brand-700">
              →
            </span>
          </Link>
        )}

        {report.observation && (
          <AiObservationCard observation={report.observation} />
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white px-5 py-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-slate-900">{children}</dd>
    </div>
  );
}
