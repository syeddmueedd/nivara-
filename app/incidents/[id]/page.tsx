import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { RiskBreakdown } from "@/components/risk/risk-breakdown";
import { IncidentStatusBadge } from "@/components/incident/incident-status-badge";
import { StatusUpdateForm } from "@/components/incident/status-update-form";
import { AuditTrail } from "@/components/incident/audit-trail";
import { SimulatedBadge } from "@/components/simulated-badge";
import { Reveal } from "@/components/motion/reveal";
import { requireSession } from "@/lib/auth";
import { getIncident } from "@/lib/incidents/queries";
import { formatCoordinate } from "@/lib/reports/validation";
import type { IncidentStatus } from "@/lib/constants";
import { IconCheckCircle } from "@/components/icons";

export const metadata: Metadata = { title: "Incident" };

const WASTE_LABEL: Record<string, string> = {
  plastic: "Plastic",
  organic: "Organic",
  construction_debris: "Construction debris",
  sewage: "Sewage",
  silt: "Silt",
  mixed: "Mixed",
  other: "Other",
};

export default async function IncidentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("/reports");
  const { id } = await params;

  const incident = await getIncident(id);
  if (!incident) notFound();

  const isAuthority =
    session.profile.role === "authority" || session.profile.role === "admin";

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-14">
        <Link
          href={isAuthority ? "/dashboard" : "/reports"}
          className="text-sm font-medium text-brand-700 hover:text-brand-800"
        >
          ← {isAuthority ? "Dashboard" : "My reports"}
        </Link>

        <Reveal mode="mount">
          <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-widest text-brand-700">
                {incident.reference}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                {incident.title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {incident.isSimulated && <SimulatedBadge />}
              <IncidentStatusBadge status={incident.status as IncidentStatus} />
            </div>
          </div>
        </Reveal>

        <Reveal mode="mount" index={1} staggerMs={80}>
          <dl className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-sm shadow-slate-900/[0.03] sm:grid-cols-3">
            <Fact label="Reports merged">{incident.reportCount}</Fact>
            <Fact label="Category">
              {incident.primaryWasteType ? (
                (WASTE_LABEL[incident.primaryWasteType] ?? incident.primaryWasteType)
              ) : (
                <span className="text-slate-500">Not classified</span>
              )}
            </Fact>
            <Fact label="Ward">
              {incident.area ? (
                `${incident.area.name}, ${incident.area.city}`
              ) : (
                <span className="text-slate-500">Not matched</span>
              )}
            </Fact>
            <Fact label="Location">
              <span className="font-mono text-xs">
                {formatCoordinate(incident.lat)}, {formatCoordinate(incident.lng)}
              </span>
            </Fact>
            <Fact label="First reported">
              {new Date(incident.firstReportedAt).toLocaleString()}
            </Fact>
            <Fact label="Last reported">
              {new Date(incident.lastReportedAt).toLocaleString()}
            </Fact>
            {isAuthority && (
              <Fact label="Assigned to">
                {incident.assignedTo ? (
                  incident.assignedTo.name || "Unnamed authority account"
                ) : (
                  <span className="text-slate-500">Unassigned</span>
                )}
              </Fact>
            )}
          </dl>
        </Reveal>

        {incident.resolvedAt && (
          <Reveal mode="mount" index={2} staggerMs={80}>
            <p className="mt-4 flex items-start gap-2.5 rounded-2xl bg-risk-low-soft px-5 py-4 text-sm text-risk-low">
              <IconCheckCircle className="mt-0.5 size-4.5 shrink-0" />
              <span>
                Resolved {new Date(incident.resolvedAt).toLocaleString()}
                {incident.resolutionNotes ? ` · ${incident.resolutionNotes}` : ""}
              </span>
            </p>
          </Reveal>
        )}

        {/* ------------------------------------------------- status + audit */}
        {isAuthority && (
          <Reveal mode="scroll">
            <StatusUpdateForm
              incidentId={incident.id}
              currentStatus={incident.status as IncidentStatus}
            />

            <div className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
              <h3 className="text-sm font-semibold text-slate-900">Audit trail</h3>
              <AuditTrail entries={incident.auditTrail} />
            </div>
          </Reveal>
        )}

        {/* ------------------------------------------------------ risk score */}
        <Reveal mode="scroll" className="mt-8">
          {incident.factors.length > 0 ? (
            <RiskBreakdown
              totalScore={incident.riskScore}
              riskLevel={incident.riskLevel}
              factors={incident.factors}
              aiRecommendedPriority={incident.aiRecommendedPriority}
              computedAt={incident.latestRun?.computedAt ?? incident.riskScoredAt}
            />
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">
              This incident has not been scored yet.
            </p>
          )}
        </Reveal>

        {incident.runHistory.length > 1 && (
          <details className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
            <summary className="cursor-pointer text-sm font-medium text-slate-900">
              Scoring history · {incident.runHistory.length} runs
            </summary>
            <ul className="mt-3 space-y-1.5">
              {incident.runHistory.map((run) => (
                <li
                  key={run.runId}
                  className="flex items-center justify-between gap-4 font-mono text-xs text-slate-600"
                >
                  <span>{new Date(run.computedAt).toLocaleString()}</span>
                  <span className="tabular-nums">
                    {run.totalScore} · {run.riskLevel}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Every run is kept. A score is never overwritten, so how this incident
              was ranked over time stays auditable.
            </p>
          </details>
        )}

        {/* --------------------------------------------------- linked reports */}
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-slate-900">
            Evidence · {incident.reports.length} report
            {incident.reports.length === 1 ? "" : "s"} visible to you
          </h2>

          {incident.hiddenReportCount > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              {incident.hiddenReportCount} further report
              {incident.hiddenReportCount === 1 ? " was" : "s were"} merged into this
              incident by other people. Their photos and descriptions are not shown
              to you.
            </p>
          )}

          <ul className="mt-4 space-y-4">
            {incident.reports.map((report, reportIndex) => (
              <li
                key={report.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"
              >
                <Reveal
                  mode="scroll"
                  index={reportIndex}
                  staggerMs={80}
                  className="flex flex-col gap-4 p-4 sm:flex-row"
                >
                  {report.imageUrl ? (
                    <Image
                      src={report.imageUrl}
                      alt="Report evidence"
                      width={320}
                      height={320}
                      unoptimized
                      className="h-40 w-full shrink-0 rounded-xl bg-slate-100 object-cover sm:w-48"
                    />
                  ) : (
                    <div className="flex h-40 w-full shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-600 sm:w-48">
                      no image
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600">
                        {report.linkReason === "seed"
                          ? "first report"
                          : `merged · ${report.distanceM ?? 0} m away`}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(report.created_at).toLocaleString()}
                      </span>
                    </div>

                    {report.description && (
                      <p className="mt-2 text-sm text-slate-700">
                        {report.description}
                      </p>
                    )}
                    {report.address_text && (
                      <p className="mt-1 text-xs text-slate-500">
                        {report.address_text}
                      </p>
                    )}

                    {report.observation?.analysis_error ? (
                      <p className="mt-3 rounded-xl bg-risk-medium-soft px-3 py-2 text-xs text-risk-medium">
                        Image analysis did not complete for this report.
                      </p>
                    ) : report.observation ? (
                      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
                        <p className="text-xs text-slate-700">
                          {report.observation.observations}
                        </p>
                        <p className="mt-1.5 font-mono text-xs text-slate-500">
                          {report.observation.blockage_severity ?? "—"} ·{" "}
                          {report.observation.water_accumulation_visible
                            ? "standing water"
                            : "no standing water"}
                          {report.observation.confidence !== null &&
                            ` · ${Math.round(report.observation.confidence * 100)}% confidence`}
                        </p>
                        {report.observation.waste_types.length > 0 && (
                          <p className="mt-1 text-xs text-slate-500">
                            {report.observation.waste_types
                              .map((type) => WASTE_LABEL[type] ?? type)
                              .join(", ")}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500">
                        No image analysis recorded for this report.
                      </p>
                    )}
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          Photographs are served through short-lived private links and are not
          publicly accessible. The public map shows only a rounded position for this
          incident, never the exact coordinates above.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}

function Fact({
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
