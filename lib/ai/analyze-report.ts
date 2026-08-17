import type { ReportStatus } from "@/lib/constants";
import {
  VisionProviderError,
  type VisionProvider,
  type VisionProviderErrorCode,
} from "./provider";
import { validateVisionAnalysis, type VisionAnalysis } from "./schema";

/**
 * Phase 6 orchestration.
 *
 * Every external interaction is injected, so the whole pipeline — including the
 * failure paths that are hardest to reach in a browser — is unit-testable with
 * no network, no Supabase and no API key. The route handler supplies the real
 * implementations.
 *
 * Nothing in here ever deletes a report or a stored image. A failed analysis
 * leaves the citizen's evidence exactly as it was and only changes status.
 */

export type AnalysisFailureCode =
  | VisionProviderErrorCode
  | "missing_image"
  | "storage_error"
  | "database_error";

export type ClaimedReport = {
  id: string;
  imagePath: string;
  description: string | null;
  addressText: string | null;
};

export type SaveObservationInput = {
  reportId: string;
  analysis: VisionAnalysis;
  notes: string[];
  model: string;
  modelVersion: string | null;
};

export type AnalyzeDeps = {
  /**
   * Read the report as the *caller*, through Row Level Security. Returns null
   * when the report does not exist or the caller may not see it — deliberately
   * indistinguishable, so probing ids reveals nothing.
   */
  loadReportForCaller(
    reportId: string,
  ): Promise<{ id: string; status: ReportStatus } | null>;

  /**
   * Atomically move the report into `analyzing`, but only from a status that is
   * allowed to be claimed. Returns null when another run already holds it.
   * This compare-and-set is the duplicate-processing guard.
   */
  claimForAnalysis(reportId: string): Promise<ClaimedReport | null>;

  /** Fetch the image via a short-lived signed URL. Null when it is gone. */
  fetchImage(
    imagePath: string,
  ): Promise<{ base64: string; mediaType: string } | null>;

  provider: VisionProvider;

  saveObservation(input: SaveObservationInput): Promise<void>;
  recordFailure(
    reportId: string,
    code: AnalysisFailureCode,
    message: string,
  ): Promise<void>;
  markAnalyzed(reportId: string): Promise<void>;
};

export type AnalyzeOutcome =
  | { kind: "analyzed"; analysis: VisionAnalysis; notes: string[]; model: string }
  | { kind: "not_found" }
  | { kind: "conflict"; currentStatus: ReportStatus }
  | { kind: "not_configured"; message: string }
  | { kind: "failed"; code: AnalysisFailureCode; message: string };

/** Human-safe messages. None of these can contain a credential. */
const FAILURE_MESSAGE: Record<AnalysisFailureCode, string> = {
  not_configured: "Image analysis is not configured on this server.",
  timeout: "The vision provider did not respond in time.",
  rate_limited: "The vision provider is busy. Try again shortly.",
  provider_error: "The vision provider could not complete the analysis.",
  invalid_response: "The vision provider returned output NIVARA could not trust.",
  missing_image: "The photo for this report could not be retrieved.",
  storage_error: "The photo could not be read from storage.",
  database_error: "The analysis could not be saved.",
};

export async function analyzeReport(
  reportId: string,
  deps: AnalyzeDeps,
): Promise<AnalyzeOutcome> {
  // 1. Authorisation first. RLS decides; we never compare user ids by hand.
  const visible = await deps.loadReportForCaller(reportId);
  if (!visible) return { kind: "not_found" };

  // 2. Check configuration BEFORE claiming. Claiming first would strand the
  //    report in `analyzing` on a server that can never analyse anything.
  if (!deps.provider.isConfigured()) {
    return {
      kind: "not_configured",
      message: FAILURE_MESSAGE.not_configured,
    };
  }

  // 3. Compare-and-set. Two concurrent requests: one wins, the other conflicts.
  let claimed: ClaimedReport | null;
  try {
    claimed = await deps.claimForAnalysis(reportId);
  } catch {
    return { kind: "failed", code: "database_error", message: FAILURE_MESSAGE.database_error };
  }
  if (!claimed) return { kind: "conflict", currentStatus: visible.status };

  // From here the report is `analyzing` and every exit must resolve that.
  try {
    let image: { base64: string; mediaType: string } | null;
    try {
      image = await deps.fetchImage(claimed.imagePath);
    } catch {
      return await fail(deps, reportId, "storage_error");
    }
    if (!image) return await fail(deps, reportId, "missing_image");

    let response;
    try {
      response = await deps.provider.analyse({
        image,
        description: claimed.description,
        landmark: claimed.addressText,
      });
    } catch (cause) {
      const code: AnalysisFailureCode =
        cause instanceof VisionProviderError ? cause.code : "provider_error";
      const message =
        cause instanceof VisionProviderError ? cause.message : FAILURE_MESSAGE.provider_error;
      return await fail(deps, reportId, code, message);
    }

    // 4. Raw model output is validated before it can touch the database.
    const validation = validateVisionAnalysis(response.raw);
    if (!validation.ok) {
      return await fail(
        deps,
        reportId,
        "invalid_response",
        `${FAILURE_MESSAGE.invalid_response} ${validation.issues.join(" ")}`.trim(),
      );
    }

    try {
      await deps.saveObservation({
        reportId,
        analysis: validation.value,
        notes: validation.notes,
        model: response.model,
        modelVersion: response.modelVersion,
      });
      await deps.markAnalyzed(reportId);
    } catch {
      return await fail(deps, reportId, "database_error");
    }

    return {
      kind: "analyzed",
      analysis: validation.value,
      notes: validation.notes,
      model: response.model,
    };
  } catch {
    // Nothing should reach here, but a stuck `analyzing` row is worse than a
    // recorded failure, so catch everything.
    return await fail(deps, reportId, "provider_error");
  }
}

async function fail(
  deps: AnalyzeDeps,
  reportId: string,
  code: AnalysisFailureCode,
  message = FAILURE_MESSAGE[code],
): Promise<AnalyzeOutcome> {
  try {
    await deps.recordFailure(reportId, code, message);
  } catch {
    // Even if recording the failure fails, report the original cause rather
    // than masking it with a database error.
  }
  return { kind: "failed", code, message };
}

export { FAILURE_MESSAGE };
