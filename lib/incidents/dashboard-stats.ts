import {
  INCIDENT_STATUS_META,
  RISK_LEVELS,
  type IncidentStatus,
  type RiskLevel,
} from "@/lib/constants";
import type { DashboardIncident } from "./dashboard-queries";

/**
 * Pure functions over an already-fetched incident list — no Supabase import,
 * no clock, no I/O. The same "purity as a testing strategy" this project
 * already uses for computeRiskScore: every branch here is a plain unit test.
 */

export type DashboardStats = {
  total: number;
  openCount: number;
  resolvedCount: number;
  rejectedCount: number;
  /** Open incidents only — a resolved critical is not an active risk. */
  openByRiskLevel: Record<RiskLevel, number>;
  /** Open, high or critical risk. The single number that matters most. */
  urgentOpenCount: number;
};

export function computeDashboardStats(
  incidents: readonly DashboardIncident[],
): DashboardStats {
  const openByRiskLevel = Object.fromEntries(
    RISK_LEVELS.map((level) => [level, 0]),
  ) as Record<RiskLevel, number>;

  let openCount = 0;
  let resolvedCount = 0;
  let rejectedCount = 0;
  let urgentOpenCount = 0;

  for (const incident of incidents) {
    if (incident.status === "resolved") {
      resolvedCount += 1;
      continue;
    }
    if (incident.status === "rejected") {
      rejectedCount += 1;
      continue;
    }
    openCount += 1;
    openByRiskLevel[incident.riskLevel] += 1;
    if (incident.riskLevel === "high" || incident.riskLevel === "critical") {
      urgentOpenCount += 1;
    }
  }

  return {
    total: incidents.length,
    openCount,
    resolvedCount,
    rejectedCount,
    openByRiskLevel,
    urgentOpenCount,
  };
}

export type DashboardFilters = {
  status: IncidentStatus | "all";
  riskLevel: RiskLevel | "all";
  ward: string | "all";
};

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilters = {
  status: "all",
  riskLevel: "all",
  ward: "all",
};

export function filterDashboardIncidents(
  incidents: readonly DashboardIncident[],
  filters: DashboardFilters,
): DashboardIncident[] {
  return incidents.filter((incident) => {
    if (filters.status !== "all" && incident.status !== filters.status) {
      return false;
    }
    if (filters.riskLevel !== "all" && incident.riskLevel !== filters.riskLevel) {
      return false;
    }
    if (filters.ward !== "all" && incident.areaName !== filters.ward) {
      return false;
    }
    return true;
  });
}

/** Unique, sorted ward names present in the list — feeds the filter's options. */
export function listWardOptions(incidents: readonly DashboardIncident[]): string[] {
  const wards = new Set<string>();
  for (const incident of incidents) {
    if (incident.areaName) wards.add(incident.areaName);
  }
  return [...wards].sort((a, b) => a.localeCompare(b));
}

/** Statuses worth offering in the filter, in the same order as INCIDENT_STATUSES. */
export function listStatusOptions(): IncidentStatus[] {
  return Object.keys(INCIDENT_STATUS_META) as IncidentStatus[];
}
