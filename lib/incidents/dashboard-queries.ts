import { createClient } from "@/lib/supabase/server";
import { isRiskLevel } from "@/lib/map/markers";
import {
  INCIDENT_STATUSES,
  type IncidentStatus,
  type RiskLevel,
} from "@/lib/constants";

/**
 * Read model for the authority dashboard's overview stats and priority
 * queue. Read entirely through the caller's own client, exactly like
 * lib/incidents/map-queries.ts — RLS decides who sees anything at all, this
 * module never widens it.
 *
 * A separate query from listAuthorityIncidents() in map-queries.ts on
 * purpose: the map needs plottable coordinates and nothing else, the queue
 * needs the numeric score and last-updated time and doesn't care whether a
 * coordinate is renderable. Duplicating a small SELECT keeps Phase 9's
 * already-verified map code untouched rather than reshaping it to also serve
 * Phase 10.
 */

export type DashboardIncident = {
  id: string;
  reference: string;
  title: string;
  status: IncidentStatus;
  riskLevel: RiskLevel;
  riskScore: number;
  reportCount: number;
  areaName: string | null;
  city: string | null;
  lastReportedAt: string | null;
  updatedAt: string;
  isSimulated: boolean;
  href: string;
};

const DASHBOARD_LIMIT = 500;

export async function listDashboardIncidents(): Promise<DashboardIncident[]> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("incidents")
    .select(
      "id, reference, title, status, risk_level, risk_score, report_count, last_reported_at, updated_at, is_simulated, area_context ( name, city )",
    )
    .order("risk_score", { ascending: false })
    .order("last_reported_at", { ascending: false })
    .limit(DASHBOARD_LIMIT);

  return (data ?? []).flatMap((row) => {
    if (!isRiskLevel(row.risk_level)) return [];
    if (!(INCIDENT_STATUSES as readonly string[]).includes(row.status)) return [];

    const area = Array.isArray(row.area_context)
      ? (row.area_context[0] ?? null)
      : ((row.area_context as { name: string; city: string } | null) ?? null);

    return [
      {
        id: row.id,
        reference: row.reference,
        title: row.title,
        status: row.status as IncidentStatus,
        riskLevel: row.risk_level,
        riskScore: row.risk_score,
        reportCount: row.report_count,
        areaName: area?.name ?? null,
        city: area?.city ?? null,
        lastReportedAt: row.last_reported_at,
        updatedAt: row.updated_at,
        isSimulated: row.is_simulated,
        href: `/incidents/${row.id}`,
      },
    ];
  });
}
