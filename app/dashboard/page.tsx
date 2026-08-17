import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { IncidentMap } from "@/components/map/incident-map";
import { DashboardStatsPanel } from "@/components/incident/dashboard-stats-panel";
import { PriorityQueue } from "@/components/incident/priority-queue";
import { Reveal } from "@/components/motion/reveal";
import { requireAuthority } from "@/lib/auth";
import { listAuthorityIncidents } from "@/lib/incidents/map-queries";
import { listDashboardIncidents } from "@/lib/incidents/dashboard-queries";
import { computeDashboardStats } from "@/lib/incidents/dashboard-stats";

export const metadata: Metadata = { title: "Authority dashboard" };

export default async function DashboardPage() {
  // Authorisation lives here, not in proxy.ts. A signed-in citizen who reaches
  // this URL is sent to /forbidden with an explanation.
  const session = await requireAuthority();

  // Two reads, both through the caller's own RLS-scoped client: the map wants
  // plottable coordinates, the queue and stats want the numeric score. Kept
  // separate so Phase 9's already-verified map query never has to change
  // shape to serve Phase 10 too.
  const [mapIncidents, dashboardIncidents] = await Promise.all([
    listAuthorityIncidents(),
    listDashboardIncidents(),
  ]);
  const stats = computeDashboardStats(dashboardIncidents);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-14">
        <Reveal mode="mount">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
                Civic operations
              </h1>
              <p className="mt-3 text-slate-600">
                Real-time visibility into incidents, risk and response.
              </p>
            </div>
            <p className="rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
              {session.profile.full_name || session.email} ·{" "}
              <span className="font-mono text-xs">{session.profile.role}</span>
            </p>
          </div>
        </Reveal>

        <section className="mt-10">
          <Reveal mode="mount" index={1} staggerMs={60}>
            <h2 className="text-sm font-semibold text-slate-900">Overview</h2>
          </Reveal>
          <div className="mt-3">
            <DashboardStatsPanel stats={stats} />
          </div>
        </section>

        <Reveal
          as="div"
          mode="mount"
          index={5}
          staggerMs={60}
          className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6"
        >
          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Operational map
              </h2>
              <Link
                href="/map"
                className="text-sm font-medium text-brand-700 hover:text-brand-800"
              >
                See the public map
              </Link>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Exact coordinates, highest risk first. Select an incident to open its
              evidence and score breakdown.
            </p>

            <div className="mt-4">
              <IncidentMap incidents={mapIncidents} mode="authority" />
            </div>
          </section>
        </Reveal>

        <Reveal
          as="div"
          mode="mount"
          index={6}
          staggerMs={60}
          className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6"
        >
          <section>
            <h2 className="text-sm font-semibold text-slate-900">
              Priority queue
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Ordered by transparent risk score, highest first. Select an
              incident to update its status or read its full evidence.
            </p>
            <PriorityQueue incidents={dashboardIncidents} />
          </section>
        </Reveal>
      </main>
      <SiteFooter />
    </>
  );
}
