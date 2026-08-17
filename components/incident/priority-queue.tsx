"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RiskBadge } from "@/components/risk-badge";
import { IncidentStatusBadge } from "@/components/incident/incident-status-badge";
import { SimulatedBadge } from "@/components/simulated-badge";
import { IconArrowRight, IconClipboardList } from "@/components/icons";
import { RISK_LEVELS, RISK_META, type IncidentStatus, type RiskLevel } from "@/lib/constants";
import {
  DEFAULT_DASHBOARD_FILTERS,
  filterDashboardIncidents,
  listStatusOptions,
  listWardOptions,
  type DashboardFilters,
} from "@/lib/incidents/dashboard-stats";
import type { DashboardIncident } from "@/lib/incidents/dashboard-queries";

/**
 * Ordered by transparent risk score (the query's own ORDER BY — filtering
 * here never re-sorts), filterable by status, risk level and ward without a
 * round trip: the whole list is already on the page and RLS-scoped, so
 * client-side filtering is honest, not a shortcut around authorisation.
 */
export function PriorityQueue({ incidents }: { incidents: DashboardIncident[] }) {
  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_DASHBOARD_FILTERS);

  const wardOptions = useMemo(() => listWardOptions(incidents), [incidents]);
  const statusOptions = useMemo(() => listStatusOptions(), []);
  const visible = useMemo(
    () => filterDashboardIncidents(incidents, filters),
    [incidents, filters],
  );

  if (incidents.length === 0) {
    return (
      <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-inset ring-slate-200">
          <IconClipboardList className="size-5" />
        </span>
        <div>
          <p className="text-sm font-medium text-slate-700">No active incidents</p>
          <p className="mt-1 text-sm text-slate-500">
            Your city is currently quiet. As soon as a drain is reported, it
            appears here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mt-3 flex flex-wrap gap-2">
        <FilterSelect
          label="Status"
          value={filters.status}
          onChange={(value) =>
            setFilters((f) => ({ ...f, status: value as IncidentStatus | "all" }))
          }
          options={statusOptions.map((status) => ({
            value: status,
            label: status.replace(/_/g, " "),
          }))}
        />
        <FilterSelect
          label="Risk"
          value={filters.riskLevel}
          onChange={(value) =>
            setFilters((f) => ({ ...f, riskLevel: value as RiskLevel | "all" }))
          }
          options={RISK_LEVELS.map((level) => ({ value: level, label: RISK_META[level].label }))}
        />
        {wardOptions.length > 0 && (
          <FilterSelect
            label="Ward"
            value={filters.ward}
            onChange={(value) => setFilters((f) => ({ ...f, ward: value }))}
            options={wardOptions.map((ward) => ({ value: ward, label: ward }))}
          />
        )}
        {(filters.status !== "all" || filters.riskLevel !== "all" || filters.ward !== "all") && (
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_DASHBOARD_FILTERS)}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-brand-700 hover:text-brand-800"
          >
            Clear filters
          </button>
        )}
      </div>

      <p className="mt-3 text-xs text-slate-500">
        {visible.length} of {incidents.length} incident{incidents.length === 1 ? "" : "s"}
      </p>

      {visible.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">
          No incidents match these filters.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 shadow-sm shadow-slate-900/[0.03]">
          {visible.map((incident) => (
            <li key={incident.id}>
              <Link
                href={incident.href}
                className="group flex flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0 transition-transform duration-200 ease-nivara group-hover:translate-x-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">
                      {incident.reference}
                    </span>
                    <IncidentStatusBadge status={incident.status} />
                    {incident.isSimulated && <SimulatedBadge />}
                  </div>
                  <p className="mt-1 truncate text-sm font-medium text-slate-900">
                    {incident.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[incident.areaName, incident.city].filter(Boolean).join(", ") ||
                      "Ward not matched"}{" "}
                    · {incident.reportCount} report{incident.reportCount === 1 ? "" : "s"}
                    {incident.lastReportedAt &&
                      ` · last ${new Date(incident.lastReportedAt).toLocaleDateString()}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="transition-transform duration-200 ease-nivara group-hover:scale-105">
                    <RiskBadge level={incident.riskLevel} score={incident.riskScore} size="sm" />
                  </span>
                  <IconArrowRight
                    aria-hidden
                    className="size-4 shrink-0 -translate-x-1 text-slate-300 opacity-0 transition-all duration-200 ease-nivara group-hover:translate-x-0 group-hover:opacity-100"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs">
      <span className="font-medium text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-transparent text-slate-900 focus-visible:outline-none"
        aria-label={`Filter by ${label.toLowerCase()}`}
      >
        <option value="all">All</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
