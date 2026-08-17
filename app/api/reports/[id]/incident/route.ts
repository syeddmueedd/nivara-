import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DUPLICATE_RADIUS_METRES,
  DUPLICATE_WINDOW_HOURS,
} from "@/lib/constants";
import { computeRiskScore } from "@/lib/risk/engine";
import { gatherRiskInput, type RiskDataSource } from "@/lib/risk/gather";
import { persistRiskScore } from "@/lib/risk/persist";
import {
  processReport,
  type AttachResult,
  type IncidentContext,
  type ProcessDeps,
} from "@/lib/incidents/process-report";

/**
 * POST /api/reports/:id/incident
 *
 * Adds a report to an incident — matching an existing one within the locked
 * 75 m / 72 h rule or creating a new one — then re-scores that incident with
 * the Phase 7 engine.
 *
 * Same two-client pattern as the analysis route: the caller's client (RLS)
 * decides whether this person may touch this report at all; the service-role
 * client performs the privileged work. No browser can execute either database
 * function — EXECUTE is revoked from `anon` and `authenticated`.
 *
 * Safe to call repeatedly. The database function is idempotent, so a retry
 * re-scores the incident without duplicating anything.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { error: "invalid_report_id", message: "That report id is not valid." },
      { status: 400 },
    );
  }

  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json(
      { error: "unauthorized", message: "Sign in to continue." },
      { status: 401 },
    );
  }

  const supabase = await createClient();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "not_configured", message: "Incident processing is not configured." },
      { status: 503 },
    );
  }

  const deps: ProcessDeps = {
    async loadReportForCaller(reportId) {
      const { data } = await supabase
        .from("reports")
        .select("id")
        .eq("id", reportId)
        .maybeSingle();
      return data ? { id: data.id } : null;
    },

    async attach(reportId): Promise<AttachResult> {
      // Thresholds are passed from lib/constants.ts so there is one source of
      // truth. The function refuses anything wider than the locked rule.
      const { data, error } = await admin.rpc("attach_report_to_incident", {
        p_report_id: reportId,
        p_radius_metres: DUPLICATE_RADIUS_METRES,
        p_window_hours: DUPLICATE_WINDOW_HOURS,
      });

      const row = Array.isArray(data) ? data[0] : null;
      if (error || !row) throw new Error("attach_failed");

      return {
        incidentId: row.incident_id,
        created: row.created,
        alreadyLinked: row.already_linked,
        reportCount: row.report_count,
        distanceM: row.distance_m === null ? null : Number(row.distance_m),
        minutesApart: row.minutes_apart,
      };
    },

    async loadIncidentContext(incidentId): Promise<IncidentContext | null> {
      const { data: incident } = await admin
        .from("incidents")
        .select("lat, lng, area_id")
        .eq("id", incidentId)
        .maybeSingle();

      if (!incident) return null;

      const { data: links } = await admin
        .from("incident_reports")
        .select("report_id, created_at")
        .eq("incident_id", incidentId)
        .order("created_at", { ascending: false });

      const reportIds = (links ?? []).map((link) => link.report_id);
      if (reportIds.length === 0) return null;

      // Prefer the most recently analysed member report; otherwise the newest
      // linked report, so an incident with no usable analysis still scores.
      const { data: analysed } = await admin
        .from("ai_observations")
        .select("report_id, analysed_at")
        .in("report_id", reportIds)
        .is("analysis_error", null)
        .order("analysed_at", { ascending: false })
        .limit(1);

      return {
        lat: incident.lat,
        lng: incident.lng,
        areaId: incident.area_id,
        primaryReportId: analysed?.[0]?.report_id ?? reportIds[0],
      };
    },

    gather(context) {
      // The typed Supabase client and gather's deliberately structural interface
      // describe the same runtime object. Confining the cast here keeps
      // lib/risk/gather.ts free of Supabase types and unit-testable with a fake.
      return gatherRiskInput(admin as unknown as RiskDataSource, {
        lat: context.lat,
        lng: context.lng,
        primaryReportId: context.primaryReportId,
        areaId: context.areaId,
        now: new Date(),
      });
    },

    score: computeRiskScore,

    persist(incidentId, runId, result) {
      return persistRiskScore(admin, { incidentId, runId, result });
    },

    newRunId: () => crypto.randomUUID(),
  };

  const outcome = await processReport(id, deps);

  switch (outcome.kind) {
    case "processed":
      return NextResponse.json({
        status: outcome.created ? "incident_created" : "report_linked",
        incident_id: outcome.incidentId,
        already_linked: outcome.alreadyLinked,
        report_count: outcome.reportCount,
        distance_m: outcome.distanceM,
        risk: outcome.risk,
        ...(outcome.scoringError ? { scoring_error: outcome.scoringError } : {}),
      });
    case "not_found":
      return NextResponse.json(
        { error: "not_found", message: "That report was not found." },
        { status: 404 },
      );
    case "failed":
      return NextResponse.json(
        { error: outcome.code, message: outcome.message },
        { status: 502 },
      );
  }
}
