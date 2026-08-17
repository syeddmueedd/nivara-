import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { REPORT_BUCKET } from "@/lib/reports/validation";
import { getVisionProvider } from "@/lib/ai";
import {
  analyzeReport,
  type AnalyzeDeps,
  type ClaimedReport,
} from "@/lib/ai/analyze-report";
import type { ReportStatus } from "@/lib/constants";

/**
 * POST /api/reports/:id/analyze
 *
 * Runs the vision pipeline for one report.
 *
 * Two Supabase clients, on purpose:
 *   · the caller's client answers "may this person see this report?" through RLS
 *   · the service-role client performs the writes that no browser is allowed to
 *     make (status transitions, ai_observations)
 *
 * The service-role key never leaves this server, and the citizen browser flow
 * from Phase 5 still runs entirely under RLS.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signed URL lifetime for the fetch this server performs. */
const IMAGE_URL_TTL_SECONDS = 120;

/** Refuse anything larger than the bucket could legitimately hold. */
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

/** An `analyzing` row older than this is assumed abandoned and may be re-claimed. */
const STALE_ANALYSIS_MS = 5 * 60 * 1000;

/** Media types the vision request can carry. HEIC is not among them. */
const PROVIDER_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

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
      { error: "unauthorized", message: "Sign in to run analysis." },
      { status: 401 },
    );
  }

  const supabase = await createClient();

  // The service-role client is required for the privileged writes. Missing
  // configuration is a 503, not a crash.
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      {
        error: "not_configured",
        message: "Analysis is not configured on this server.",
      },
      { status: 503 },
    );
  }

  const deps: AnalyzeDeps = {
    async loadReportForCaller(reportId) {
      const { data } = await supabase
        .from("reports")
        .select("id, status")
        .eq("id", reportId)
        .maybeSingle();
      return data ? { id: data.id, status: data.status as ReportStatus } : null;
    },

    async claimForAnalysis(reportId): Promise<ClaimedReport | null> {
      const columns = "id, image_path, description, address_text";

      // Compare-and-set: only a report that is not already being analysed can
      // be claimed. Two concurrent requests cannot both succeed.
      const { data: fresh } = await admin
        .from("reports")
        .update({ status: "analyzing" })
        .eq("id", reportId)
        .in("status", ["submitted", "analysis_failed"])
        .select(columns)
        .maybeSingle();

      const claimed =
        fresh ??
        // Recover a run that died mid-flight, so a report can never be stuck
        // in `analyzing` forever.
        (
          await admin
            .from("reports")
            .update({ status: "analyzing" })
            .eq("id", reportId)
            .eq("status", "analyzing")
            .lt("updated_at", new Date(Date.now() - STALE_ANALYSIS_MS).toISOString())
            .select(columns)
            .maybeSingle()
        ).data;

      if (!claimed) return null;
      return {
        id: claimed.id,
        imagePath: claimed.image_path,
        description: claimed.description,
        addressText: claimed.address_text,
      };
    },

    async fetchImage(imagePath) {
      // Always through a short-lived signed URL — no permanent storage URL is
      // ever created, stored or transmitted.
      const { data: signed } = await supabase.storage
        .from(REPORT_BUCKET)
        .createSignedUrl(imagePath, IMAGE_URL_TTL_SECONDS);

      if (!signed?.signedUrl) return null;

      const response = await fetch(signed.signedUrl, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) return null;

      const declared = response.headers.get("content-type")?.split(";")[0]?.trim();
      const mediaType = declared && PROVIDER_MEDIA_TYPES.has(declared) ? declared : null;
      if (!mediaType) {
        // HEIC and friends. The browser normally converts to JPEG before upload,
        // so this is rare — but it must fail loudly rather than send junk.
        throw new Error("unsupported_media_type");
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) return null;

      return {
        base64: Buffer.from(buffer).toString("base64"),
        mediaType,
      };
    },

    provider: getVisionProvider(),

    async saveObservation({ reportId, analysis, notes, model, modelVersion }) {
      const { error } = await admin.from("ai_observations").upsert(
        {
          report_id: reportId,
          drain_visible: analysis.drain_visible,
          waste_detected: analysis.issue_detected,
          waste_types: analysis.issue_type,
          blockage_severity: analysis.severity,
          water_accumulation_visible: analysis.water_accumulation_visible,
          evidence_quality: analysis.evidence_quality,
          observations: analysis.observations,
          recommended_action: analysis.recommended_action,
          model,
          model_version: modelVersion,
          confidence: analysis.confidence,
          // The complete validated payload, including the advisory
          // recommended_priority, plus any clamps NIVARA applied.
          raw_response: {
            analysis,
            nivara: { validation_notes: notes, provider: getVisionProvider().id },
          },
          analysis_error: null,
          analysed_at: new Date().toISOString(),
        },
        { onConflict: "report_id" },
      );
      if (error) throw new Error("save_failed");
    },

    async recordFailure(reportId, code, message) {
      await admin.from("ai_observations").upsert(
        {
          report_id: reportId,
          analysis_error: `${code}: ${message}`.slice(0, 500),
          analysed_at: new Date().toISOString(),
        },
        { onConflict: "report_id" },
      );
      // The report and its photo are untouched — only the status changes.
      await admin
        .from("reports")
        .update({ status: "analysis_failed" })
        .eq("id", reportId);
    },

    async markAnalyzed(reportId) {
      const { error } = await admin
        .from("reports")
        .update({ status: "analyzed" })
        .eq("id", reportId);
      if (error) throw new Error("status_update_failed");
    },
  };

  const outcome = await analyzeReport(id, deps);

  switch (outcome.kind) {
    case "analyzed":
      return NextResponse.json({
        status: "analyzed",
        analysis: outcome.analysis,
        validation_notes: outcome.notes,
        model: outcome.model,
      });
    case "not_found":
      return NextResponse.json(
        { error: "not_found", message: "That report was not found." },
        { status: 404 },
      );
    case "conflict":
      return NextResponse.json(
        {
          error: "already_processed",
          message:
            outcome.currentStatus === "analyzing"
              ? "This report is already being analysed."
              : "This report has already been analysed.",
          current_status: outcome.currentStatus,
        },
        { status: 409 },
      );
    case "not_configured":
      return NextResponse.json(
        { error: "not_configured", message: outcome.message },
        { status: 503 },
      );
    case "failed":
      return NextResponse.json(
        { error: outcome.code, message: outcome.message },
        { status: outcome.code === "timeout" ? 504 : 502 },
      );
  }
}
