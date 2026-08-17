#!/usr/bin/env node
/**
 * Phase 10 tests — authority dashboard: overview stats, priority queue
 * filtering, and the status-update / audit-trail write path.
 *
 * The write path itself (update_incident_status: idempotency, the required
 * note on resolve/reject, the audit_log row, privilege lockdown, the citizen
 * rejection) was proved directly against a scratch PostgreSQL 16 — the same
 * technique used to verify attach_report_to_incident in Phase 8. What runs
 * here is everything pure: the stats and filters the dashboard renders from
 * an already-fetched, already-RLS-scoped incident list, plus source-level
 * checks that the write path never bypasses authorisation.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "./ts-loader.mjs";

const {
  computeDashboardStats,
  filterDashboardIncidents,
  listWardOptions,
  listStatusOptions,
  DEFAULT_DASHBOARD_FILTERS,
} = loadTs("lib/incidents/dashboard-stats.ts");
const { INCIDENT_STATUSES, RISK_LEVELS } = loadTs("lib/constants.ts");

const incident = (over = {}) => ({
  id: "c0000000-0000-0000-0000-000000000001",
  reference: "NIV-2026-00001",
  title: "Blocked drain · Near the bus stop",
  status: "submitted",
  riskLevel: "high",
  riskScore: 72,
  reportCount: 2,
  areaName: "Ward 42",
  city: "Mumbai",
  lastReportedAt: "2026-08-16T10:00:00Z",
  updatedAt: "2026-08-16T10:00:00Z",
  isSimulated: false,
  href: "/incidents/c0000000-0000-0000-0000-000000000001",
  ...over,
});

/* ========================================================================== */
/*  Overview stats                                                            */
/* ========================================================================== */

test("stats on an empty list are all zero, not undefined or NaN", () => {
  const stats = computeDashboardStats([]);
  assert.equal(stats.total, 0);
  assert.equal(stats.openCount, 0);
  assert.equal(stats.resolvedCount, 0);
  assert.equal(stats.rejectedCount, 0);
  assert.equal(stats.urgentOpenCount, 0);
  for (const level of RISK_LEVELS) {
    assert.equal(stats.openByRiskLevel[level], 0, `${level} should start at 0`);
  }
});

test("resolved and rejected incidents are counted but never as open risk", () => {
  const list = [
    incident({ id: "a", status: "submitted", riskLevel: "critical" }),
    incident({ id: "b", status: "resolved", riskLevel: "critical" }),
    incident({ id: "c", status: "rejected", riskLevel: "high" }),
    incident({ id: "d", status: "in_progress", riskLevel: "medium" }),
  ];
  const stats = computeDashboardStats(list);

  assert.equal(stats.total, 4);
  assert.equal(stats.openCount, 2, "submitted + in_progress");
  assert.equal(stats.resolvedCount, 1);
  assert.equal(stats.rejectedCount, 1);
  // The resolved critical must not inflate the *open* risk distribution.
  assert.equal(stats.openByRiskLevel.critical, 1);
  assert.equal(stats.openByRiskLevel.medium, 1);
  assert.equal(stats.openByRiskLevel.high, 0, "the high one is rejected, not open");
});

test("urgentOpenCount is exactly high-or-critical among open incidents", () => {
  const list = [
    incident({ id: "a", status: "submitted", riskLevel: "critical" }),
    incident({ id: "b", status: "assigned", riskLevel: "high" }),
    incident({ id: "c", status: "under_review", riskLevel: "medium" }),
    incident({ id: "d", status: "resolved", riskLevel: "critical" }),
  ];
  const stats = computeDashboardStats(list);
  assert.equal(stats.urgentOpenCount, 2);
});

test("every incident status is accounted for exactly once", () => {
  const list = INCIDENT_STATUSES.map((status, i) =>
    incident({ id: `s${i}`, status, riskLevel: "low" }),
  );
  const stats = computeDashboardStats(list);
  assert.equal(
    stats.openCount + stats.resolvedCount + stats.rejectedCount,
    INCIDENT_STATUSES.length,
    "no status silently uncounted",
  );
});

/* ========================================================================== */
/*  Priority queue filtering                                                 */
/* ========================================================================== */

const FILTER_FIXTURE = [
  incident({ id: "a", status: "submitted", riskLevel: "critical", areaName: "Ward 1" }),
  incident({ id: "b", status: "resolved", riskLevel: "low", areaName: "Ward 2" }),
  incident({ id: "c", status: "submitted", riskLevel: "low", areaName: "Ward 1" }),
  incident({ id: "d", status: "assigned", riskLevel: "high", areaName: null }),
];

test("the default filter set passes every incident through unchanged", () => {
  const result = filterDashboardIncidents(FILTER_FIXTURE, DEFAULT_DASHBOARD_FILTERS);
  assert.equal(result.length, FILTER_FIXTURE.length);
  assert.deepEqual(result, FILTER_FIXTURE, "filtering must not reorder or clone-mutate");
});

test("status, risk and ward filters each narrow independently", () => {
  assert.equal(
    filterDashboardIncidents(FILTER_FIXTURE, { ...DEFAULT_DASHBOARD_FILTERS, status: "submitted" })
      .length,
    2,
  );
  assert.equal(
    filterDashboardIncidents(FILTER_FIXTURE, { ...DEFAULT_DASHBOARD_FILTERS, riskLevel: "low" })
      .length,
    2,
  );
  assert.equal(
    filterDashboardIncidents(FILTER_FIXTURE, { ...DEFAULT_DASHBOARD_FILTERS, ward: "Ward 1" })
      .length,
    2,
  );
});

test("filters combine with AND, not OR", () => {
  const result = filterDashboardIncidents(FILTER_FIXTURE, {
    status: "submitted",
    riskLevel: "low",
    ward: "Ward 1",
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "c");
});

test("an incident with no ward never matches a specific ward filter", () => {
  const result = filterDashboardIncidents(FILTER_FIXTURE, {
    ...DEFAULT_DASHBOARD_FILTERS,
    ward: "Ward 1",
  });
  assert.ok(!result.some((i) => i.id === "d"), "the null-ward incident must not leak in");
});

test("ward options are unique, sorted, and exclude incidents with no ward", () => {
  const wards = listWardOptions(FILTER_FIXTURE);
  assert.deepEqual(wards, ["Ward 1", "Ward 2"]);
});

test("status options cover every incident status, in the same order", () => {
  const options = listStatusOptions();
  assert.deepEqual(options, INCIDENT_STATUSES);
});

/* ========================================================================== */
/*  The write path never bypasses authorisation                              */
/* ========================================================================== */

test("the status-update action re-validates the session, not just the form", () => {
  const source = readFileSync("app/dashboard/actions.ts", "utf8");
  assert.match(source, /"use server"/);
  assert.match(source, /requireAuthority\(\)/, "must revalidate role from the database");
  assert.match(source, /createAdminClient/, "audit_log has no authenticated write policy");
  assert.match(source, /rpc\("update_incident_status"/);
  // The actor's role is read from the server session, never from the form body.
  assert.doesNotMatch(source, /formData\.get\("(actor_role|role)"\)/);
});

test("the dashboard read queries stay on the caller's own client", () => {
  const source = readFileSync("lib/incidents/dashboard-queries.ts", "utf8");
  assert.doesNotMatch(source, /createAdminClient/);
  assert.match(source, /@\/lib\/supabase\/server/);
});

test("the status-update form is a client component with no server credentials", () => {
  const source = readFileSync("components/incident/status-update-form.tsx", "utf8");
  assert.match(source, /"use client"/);
  assert.doesNotMatch(source, /supabase\/admin|SERVICE_ROLE/);
});

test("both incident-page write UI pieces are gated behind isAuthority", () => {
  const source = readFileSync("app/incidents/[id]/page.tsx", "utf8");
  const formAt = source.indexOf("<StatusUpdateForm");
  const trailAt = source.indexOf("<AuditTrail");
  assert.ok(formAt > -1 && trailAt > formAt, "both pieces must be present, in order");

  // The nearest "isAuthority && (" gate before StatusUpdateForm must be close
  // enough that nothing ungated sits between the gate and the form.
  const gateAt = source.lastIndexOf("isAuthority && (", formAt);
  assert.ok(gateAt > -1, "no isAuthority gate found before StatusUpdateForm");

  const gated = source.slice(gateAt, trailAt + "<AuditTrail".length);
  assert.match(gated, /StatusUpdateForm/);
  assert.match(gated, /AuditTrail/);
  // And that gate must not close before AuditTrail — count braces is overkill;
  // checking no *earlier* closing of this specific conditional is enough here
  // because the two components are adjacent siblings inside the same block.
  assert.doesNotMatch(
    source.slice(gateAt, formAt),
    /\)\}\s*\n\s*<(?!StatusUpdateForm)/,
    "the gate appears to close before reaching StatusUpdateForm",
  );
});

/* ========================================================================== */
/*  The database function: privilege, atomicity, and the two required rules  */
/* ========================================================================== */

test("update_incident_status is locked down like every other privileged write", () => {
  const sql = readFileSync(
    "supabase/migrations/20260816140000_update_incident_status.sql",
    "utf8",
  );

  assert.match(sql, /security invoker/);
  assert.match(sql, /set search_path = ''/);
  assert.match(
    sql,
    /revoke all on function public\.update_incident_status[\s\S]*?from public, anon, authenticated/,
  );
  assert.match(
    sql,
    /grant execute on function public\.update_incident_status[\s\S]*?to service_role/,
  );

  // Both the status write and the audit_log insert happen inside the same
  // function body — one transaction, not two round trips that could half-land.
  assert.match(sql, /update public\.incidents/);
  assert.match(sql, /insert into public\.audit_log/);

  // A note is required specifically for resolved/rejected, not every change.
  assert.match(sql, /'resolved', 'rejected'.*v_note is null/s);

  // Idempotent: resubmitting the same status must be checked before that
  // note requirement, so a retry of an already-resolved incident never fails
  // on a rule that only matters when something actually changes.
  const idempotencyAt = sql.indexOf("v_old.status = p_new_status");
  const noteCheckAt = sql.indexOf("v_note is null then");
  assert.ok(idempotencyAt > -1 && noteCheckAt > -1 && idempotencyAt < noteCheckAt);

  // A citizen actor is rejected inside the function itself, not only by the
  // caller — defence in depth, same discipline as every service-role caller
  // in this codebase.
  assert.match(sql, /p_actor_role not in \('authority', 'admin'\)/);

  // First-touch assignment never steals an incident someone else claimed.
  assert.match(sql, /assigned_to\s*=\s*coalesce\(i\.assigned_to, p_actor_id\)/);
});

test("no schema change was needed — every touched column already existed", () => {
  const sql = readFileSync(
    "supabase/migrations/20260816140000_update_incident_status.sql",
    "utf8",
  );
  assert.doesNotMatch(sql, /create table|alter table.*add column/i);
});
