import { createClient } from "@/lib/supabase/server";
import { REPORT_BUCKET } from "@/lib/reports/validation";
import { RISK_LEVELS, type RiskLevel } from "@/lib/constants";
import type { RiskBreakdownFactor } from "@/components/risk/risk-breakdown";

const SIGNED_URL_TTL_SECONDS = 300;

/**
 * Incident detail, read entirely through the caller's own client.
 *
 * Authorisation is therefore RLS's job, not this module's, and it is doing two
 * things at once: an authority sees every linked report, while a citizen sees
 * the incident (because one of their reports is attached) but only *their own*
 * report inside it. Nobody else's photo or description leaks through the join —
 * without a single `if (role === …)` in this file.
 *
 * Images are only ever short-lived signed URLs. No raw storage URL is built,
 * stored or returned anywhere.
 */

export type IncidentReportSummary = {
  id: string;
  description: string | null;
  address_text: string | null;
  created_at: string;
  status: string;
  imageUrl: string | null;
  linkReason: string;
  distanceM: number | null;
  observation: {
    waste_types: string[];
    blockage_severity: string | null;
    water_accumulation_visible: boolean | null;
    evidence_quality: string | null;
    confidence: number | null;
    observations: string | null;
    recommended_action: string | null;
    analysis_error: string | null;
    /** Advisory only. Never used to rank. */
    recommended_priority: RiskLevel | null;
  } | null;
};

export type IncidentScoringRun = {
  runId: string;
  totalScore: number;
  riskLevel: RiskLevel;
  computedAt: string;
};

export type IncidentAuditEntry = {
  id: number;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: string;
};

export type IncidentDetail = {
  id: string;
  reference: string;
  title: string;
  status: string;
  primaryWasteType: string | null;
  lat: number;
  lng: number;
  riskScore: number;
  riskLevel: RiskLevel;
  riskScoredAt: string | null;
  reportCount: number;
  firstReportedAt: string;
  lastReportedAt: string;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  isSimulated: boolean;
  area: { name: string; city: string } | null;
  /** Only the reports the caller is permitted to see. */
  reports: IncidentReportSummary[];
  /** How many reports are attached in total, per the incident's own counter. */
  hiddenReportCount: number;
  factors: RiskBreakdownFactor[];
  latestRun: IncidentScoringRun | null;
  runHistory: IncidentScoringRun[];
  aiRecommendedPriority: RiskLevel | null;
  /** The authority who claimed this incident, if any. RLS hides this from a
   *  citizen implicitly: they never see the profiles row, not through a
   *  role check here. */
  assignedTo: { id: string; name: string | null } | null;
  /** Empty for anyone but an authority — audit_log's only policy is
   *  "authority reads", so this list is naturally empty for a citizen. */
  auditTrail: IncidentAuditEntry[];
};

export async function getIncident(id: string): Promise<IncidentDetail | null> {
  const supabase = await createClient();

  const { data: incident } = await supabase
    .from("incidents")
    .select(
      "id, reference, title, status, primary_waste_type, lat, lng, risk_score, risk_level, risk_scored_at, report_count, first_reported_at, last_reported_at, resolved_at, resolution_notes, is_simulated, area_id, assigned_to",
    )
    .eq("id", id)
    .maybeSingle();

  // RLS makes "does not exist" and "not yours" indistinguishable on purpose.
  if (!incident) return null;

  const [{ data: links }, { data: factorRows }, { data: area }, { data: auditRows }] =
    await Promise.all([
      supabase
        .from("incident_reports")
        .select("report_id, link_reason, distance_m, created_at")
        .eq("incident_id", id)
        .order("created_at", { ascending: true }),
      supabase
        .from("risk_score_factors")
        .select("run_id, factor_key, factor_label, raw_value, weight, points, explanation, total_score, risk_level, computed_at")
        .eq("incident_id", id)
        .order("computed_at", { ascending: false }),
      incident.area_id
        ? supabase
            .from("area_context")
            .select("name, city")
            .eq("id", incident.area_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      // RLS admits only an authority to audit_log; a citizen's query for the
      // same incident simply comes back empty, with no role check here.
      supabase
        .from("audit_log")
        .select("id, actor_id, actor_role, action, from_value, to_value, note, created_at")
        .eq("entity_type", "incident")
        .eq("entity_id", id)
        .order("created_at", { ascending: false }),
    ]);

  const reports = await loadVisibleReports(supabase, links ?? []);

  // Latest run first, because the rows are ordered by computed_at descending.
  const latestRunId = factorRows?.[0]?.run_id ?? null;
  const latestRows = (factorRows ?? []).filter((row) => row.run_id === latestRunId);

  const runHistory: IncidentScoringRun[] = [];
  const seenRuns = new Set<string>();
  for (const row of factorRows ?? []) {
    if (seenRuns.has(row.run_id)) continue;
    seenRuns.add(row.run_id);
    runHistory.push({
      runId: row.run_id,
      totalScore: row.total_score,
      riskLevel: row.risk_level as RiskLevel,
      computedAt: row.computed_at,
    });
  }

  // One batched lookup covers both "who is this assigned to" and every actor
  // named in the audit trail, rather than a query per name.
  const actorIds = new Set<string>();
  for (const row of auditRows ?? []) {
    if (row.actor_id) actorIds.add(row.actor_id);
  }
  if (incident.assigned_to) actorIds.add(incident.assigned_to);

  const actorNameById = new Map<string, string | null>();
  if (actorIds.size > 0) {
    const { data: actors } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", [...actorIds]);
    for (const actor of actors ?? []) {
      actorNameById.set(actor.id, actor.full_name);
    }
  }

  const auditTrail: IncidentAuditEntry[] = (auditRows ?? []).map((row) => ({
    id: row.id,
    actorName: row.actor_id ? (actorNameById.get(row.actor_id) ?? null) : null,
    actorRole: row.actor_role,
    action: row.action,
    fromStatus: readStatusField(row.from_value),
    toStatus: readStatusField(row.to_value),
    note: row.note,
    createdAt: row.created_at,
  }));

  return {
    id: incident.id,
    reference: incident.reference,
    title: incident.title,
    status: incident.status,
    primaryWasteType: incident.primary_waste_type,
    lat: incident.lat,
    lng: incident.lng,
    riskScore: incident.risk_score,
    riskLevel: incident.risk_level as RiskLevel,
    riskScoredAt: incident.risk_scored_at,
    reportCount: incident.report_count,
    firstReportedAt: incident.first_reported_at,
    lastReportedAt: incident.last_reported_at,
    resolvedAt: incident.resolved_at,
    resolutionNotes: incident.resolution_notes,
    isSimulated: incident.is_simulated,
    area: area ?? null,
    reports,
    hiddenReportCount: Math.max(0, incident.report_count - reports.length),
    factors: latestRows.map((row) => ({
      factor_key: row.factor_key,
      factor_label: row.factor_label,
      raw_value: row.raw_value,
      weight: row.weight,
      points: row.points,
      explanation: row.explanation,
    })),
    latestRun: runHistory[0] ?? null,
    runHistory,
    aiRecommendedPriority: readAiPriority(reports),
    assignedTo: incident.assigned_to
      ? { id: incident.assigned_to, name: actorNameById.get(incident.assigned_to) ?? null }
      : null,
    auditTrail,
  };
}

type LinkRow = {
  report_id: string;
  link_reason: string;
  distance_m: number | null;
};

async function loadVisibleReports(
  supabase: Awaited<ReturnType<typeof createClient>>,
  links: LinkRow[],
): Promise<IncidentReportSummary[]> {
  if (links.length === 0) return [];

  const ids = links.map((link) => link.report_id);

  // RLS filters this to the reports the caller may read. A citizen gets one row
  // back even when the incident has ten.
  const { data: reports } = await supabase
    .from("reports")
    .select("id, description, address_text, created_at, status, image_path")
    .in("id", ids)
    .order("created_at", { ascending: true });

  if (!reports || reports.length === 0) return [];

  const [{ data: signed }, { data: observations }] = await Promise.all([
    supabase.storage
      .from(REPORT_BUCKET)
      .createSignedUrls(
        reports.map((report) => report.image_path),
        SIGNED_URL_TTL_SECONDS,
      ),
    supabase
      .from("ai_observations")
      .select(
        "report_id, waste_types, blockage_severity, water_accumulation_visible, evidence_quality, confidence, observations, recommended_action, analysis_error, raw_response",
      )
      .in(
        "report_id",
        reports.map((report) => report.id),
      ),
  ]);

  const urlByPath = new Map<string, string>();
  for (const entry of signed ?? []) {
    if (entry.path && entry.signedUrl) urlByPath.set(entry.path, entry.signedUrl);
  }

  type ObservationRow = NonNullable<typeof observations>[number];
  const observationByReport = new Map<string, ObservationRow>();
  for (const observation of observations ?? []) {
    observationByReport.set(observation.report_id, observation);
  }

  const linkByReport = new Map(links.map((link) => [link.report_id, link]));

  return reports.map((report) => {
    const link = linkByReport.get(report.id);
    const observation = observationByReport.get(report.id);
    return {
      id: report.id,
      description: report.description,
      address_text: report.address_text,
      created_at: report.created_at,
      status: report.status,
      imageUrl: urlByPath.get(report.image_path) ?? null,
      linkReason: link?.link_reason ?? "seed",
      distanceM: link?.distance_m === undefined ? null : link.distance_m,
      observation: observation
        ? {
            waste_types: observation.waste_types ?? [],
            blockage_severity: observation.blockage_severity,
            water_accumulation_visible: observation.water_accumulation_visible,
            evidence_quality: observation.evidence_quality,
            confidence: observation.confidence,
            observations: observation.observations,
            recommended_action: observation.recommended_action,
            analysis_error: observation.analysis_error,
            recommended_priority: readRecommendedPriority(observation.raw_response),
          }
        : null,
    };
  });
}

/** Advisory only — shown beside the engine's verdict, never used to rank. */
function readAiPriority(reports: IncidentReportSummary[]): RiskLevel | null {
  for (const report of reports) {
    const observation = report.observation;
    if (!observation || observation.analysis_error) continue;
    if (observation.recommended_priority) return observation.recommended_priority;
  }
  return null;
}

/** audit_log stores {"status": "..."} in from_value/to_value — read it safely. */
function readStatusField(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const status = (value as { status?: unknown }).status;
  return typeof status === "string" ? status : null;
}

/** Phase 6 stores the advisory priority inside raw_response. */
function readRecommendedPriority(raw: unknown): RiskLevel | null {
  if (!raw || typeof raw !== "object") return null;
  const analysis = (raw as { analysis?: unknown }).analysis;
  if (!analysis || typeof analysis !== "object") return null;
  const value = (analysis as { recommended_priority?: unknown }).recommended_priority;
  return typeof value === "string" && (RISK_LEVELS as readonly string[]).includes(value)
    ? (value as RiskLevel)
    : null;
}
