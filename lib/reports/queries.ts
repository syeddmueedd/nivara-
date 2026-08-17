import { createClient } from "@/lib/supabase/server";
import { REPORT_BUCKET } from "./validation";

/** Signed URLs are short-lived on purpose — long enough to render a page. */
const SIGNED_URL_TTL_SECONDS = 300;

export type ReportListItem = {
  id: string;
  description: string | null;
  address_text: string | null;
  status: string;
  created_at: string;
  lat: number;
  lng: number;
  imageUrl: string | null;
};

/**
 * The signed-in user's reports.
 *
 * There is deliberately no `.eq("reporter_id", …)` filter: Row Level Security
 * already scopes this to the caller's own rows. If a policy ever regressed, the
 * page would show it rather than silently masking it.
 */
export async function listMyReports(limit = 50): Promise<{
  reports: ReportListItem[];
  error: boolean;
}> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("reports")
    .select("id, description, address_text, status, created_at, lat, lng, image_path")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) return { reports: [], error: Boolean(error) };

  // One batched call rather than one signature per row.
  const paths = data.map((report) => report.image_path);
  const signedByPath = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signed } = await supabase.storage
      .from(REPORT_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

    for (const entry of signed ?? []) {
      if (entry.path && entry.signedUrl) signedByPath.set(entry.path, entry.signedUrl);
    }
  }

  return {
    error: false,
    reports: data.map((report) => ({
      id: report.id,
      description: report.description,
      address_text: report.address_text,
      status: report.status,
      created_at: report.created_at,
      lat: report.lat,
      lng: report.lng,
      imageUrl: signedByPath.get(report.image_path) ?? null,
    })),
  };
}

export type ReportObservation = {
  drain_visible: boolean | null;
  waste_detected: boolean | null;
  waste_types: string[];
  blockage_severity: string | null;
  water_accumulation_visible: boolean | null;
  evidence_quality: string | null;
  observations: string | null;
  recommended_action: string | null;
  confidence: number | null;
  model: string | null;
  analysis_error: string | null;
  analysed_at: string | null;
  /** Advisory only — the risk engine decides real priority. */
  recommended_priority: string | null;
  validation_notes: string[];
};

export type ReportDetail = {
  id: string;
  description: string | null;
  address_text: string | null;
  status: string;
  created_at: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  reporter_id: string | null;
  area: { name: string; city: string } | null;
  imageUrl: string | null;
  observation: ReportObservation | null;
  /** Set once Phase 8 has attached the report to an incident. */
  incidentId: string | null;
  incidentReference: string | null;
};

/**
 * A single report, or null when it does not exist or the caller may not see it.
 *
 * RLS makes those two cases indistinguishable, which is the correct behaviour:
 * a stranger probing report ids learns nothing about which ones exist.
 */
export async function getReport(id: string): Promise<ReportDetail | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("reports")
    .select(
      "id, description, address_text, status, created_at, lat, lng, accuracy_m, reporter_id, image_path, area_context ( name, city )",
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;

  const [{ data: signed }, { data: observationRow }, { data: link }] = await Promise.all([
    supabase.storage.from(REPORT_BUCKET).createSignedUrl(data.image_path, SIGNED_URL_TTL_SECONDS),
    // Separate query rather than an embedded select: one round trip more, far
    // less type machinery, and the observation is optional anyway.
    supabase
      .from("ai_observations")
      .select(
        "drain_visible, waste_detected, waste_types, blockage_severity, water_accumulation_visible, evidence_quality, observations, recommended_action, confidence, model, analysis_error, analysed_at, raw_response",
      )
      .eq("report_id", id)
      .maybeSingle(),
    supabase
      .from("incident_reports")
      .select("incident_id, incidents ( reference )")
      .eq("report_id", id)
      .maybeSingle(),
  ]);

  const area = Array.isArray(data.area_context)
    ? (data.area_context[0] ?? null)
    : ((data.area_context as { name: string; city: string } | null) ?? null);

  return {
    id: data.id,
    description: data.description,
    address_text: data.address_text,
    status: data.status,
    created_at: data.created_at,
    lat: data.lat,
    lng: data.lng,
    accuracy_m: data.accuracy_m,
    reporter_id: data.reporter_id,
    area,
    imageUrl: signed?.signedUrl ?? null,
    incidentId: link?.incident_id ?? null,
    incidentReference: readReference(link?.incidents),
    observation: observationRow
      ? {
          drain_visible: observationRow.drain_visible,
          waste_detected: observationRow.waste_detected,
          waste_types: observationRow.waste_types ?? [],
          blockage_severity: observationRow.blockage_severity,
          water_accumulation_visible: observationRow.water_accumulation_visible,
          evidence_quality: observationRow.evidence_quality,
          observations: observationRow.observations,
          recommended_action: observationRow.recommended_action,
          confidence: observationRow.confidence,
          model: observationRow.model,
          analysis_error: observationRow.analysis_error,
          analysed_at: observationRow.analysed_at,
          ...readRawResponse(observationRow.raw_response),
        }
      : null,
  };
}

function readReference(value: unknown): string | null {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  return row && typeof row === "object" && typeof (row as { reference?: unknown }).reference === "string"
    ? (row as { reference: string }).reference
    : null;
}

/**
 * `recommended_priority` and the validation notes live inside raw_response
 * rather than in dedicated columns: the existing schema already has a jsonb
 * column for the validated payload, so Phase 6 needed no migration.
 */
function readRawResponse(raw: unknown): {
  recommended_priority: string | null;
  validation_notes: string[];
} {
  const empty = { recommended_priority: null, validation_notes: [] as string[] };
  if (!raw || typeof raw !== "object") return empty;

  const record = raw as Record<string, unknown>;
  const analysis = record.analysis as Record<string, unknown> | undefined;
  const nivara = record.nivara as Record<string, unknown> | undefined;

  const priority =
    analysis && typeof analysis.recommended_priority === "string"
      ? analysis.recommended_priority
      : null;

  const notes = Array.isArray(nivara?.validation_notes)
    ? nivara.validation_notes.filter((note): note is string => typeof note === "string")
    : [];

  return { recommended_priority: priority, validation_notes: notes };
}
