import type { RiskLevel } from "@/lib/constants";
import type { RiskInput, RiskScoreResult } from "@/lib/risk/engine";
import type { PersistOutcome } from "@/lib/risk/persist";

/**
 * Phase 8 orchestration: turn a report into (or into part of) an incident, then
 * score that incident with the Phase 7 engine.
 *
 * All the hard guarantees live in the database function
 * `public.attach_report_to_incident`: matching, the duplicate-incident race, and
 * idempotency. This module sequences that call with risk scoring and maps the
 * result to something an HTTP route can return. Every dependency is injected, so
 * the whole flow — including the paths that only occur under failure — is unit
 * testable with no database and no network.
 *
 * The scoring logic is NOT reimplemented here. `deps.score` is the Phase 7
 * engine, passed in unchanged.
 */

export type AttachResult = {
  incidentId: string;
  created: boolean;
  alreadyLinked: boolean;
  reportCount: number;
  distanceM: number | null;
  minutesApart: number | null;
};

export type IncidentContext = {
  lat: number;
  lng: number;
  areaId: string | null;
  /** The report whose AI observation represents this incident. */
  primaryReportId: string;
};

export type ProcessFailureCode =
  | "attach_failed"
  | "incident_missing"
  | "scoring_failed"
  | "database_error";

export type ProcessDeps = {
  /** RLS-scoped read. Null means "does not exist or is not yours" — same thing. */
  loadReportForCaller(reportId: string): Promise<{ id: string } | null>;
  /** The atomic, race-safe, idempotent database function. */
  attach(reportId: string): Promise<AttachResult>;
  loadIncidentContext(incidentId: string): Promise<IncidentContext | null>;
  gather(context: IncidentContext): Promise<RiskInput>;
  /** The Phase 7 engine, injected rather than reimplemented. */
  score(input: RiskInput): RiskScoreResult;
  persist(
    incidentId: string,
    runId: string,
    result: RiskScoreResult,
  ): Promise<PersistOutcome>;
  newRunId(): string;
};

export type ProcessOutcome =
  | {
      kind: "processed";
      incidentId: string;
      created: boolean;
      alreadyLinked: boolean;
      reportCount: number;
      distanceM: number | null;
      risk: { score: number; level: RiskLevel } | null;
      /** Set when the incident is sound but scoring did not complete. */
      scoringError?: string;
    }
  | { kind: "not_found" }
  | { kind: "failed"; code: ProcessFailureCode; message: string };

const MESSAGE: Record<ProcessFailureCode, string> = {
  attach_failed: "This report could not be added to an incident.",
  incident_missing: "The incident for this report could not be loaded.",
  scoring_failed: "The incident was recorded but its risk score could not be saved.",
  database_error: "The incident could not be processed.",
};

export async function processReport(
  reportId: string,
  deps: ProcessDeps,
): Promise<ProcessOutcome> {
  // Authorisation first, through RLS. Never compare user ids by hand.
  const visible = await deps.loadReportForCaller(reportId);
  if (!visible) return { kind: "not_found" };

  let attached: AttachResult;
  try {
    attached = await deps.attach(reportId);
  } catch {
    // The function is one transaction: a failure leaves no partial incident,
    // no dangling link row and no drifted counter.
    return { kind: "failed", code: "attach_failed", message: MESSAGE.attach_failed };
  }

  // Re-scoring on every call is deliberate: a repeat request is a no-op for the
  // linking (already_linked), but the merged evidence may have changed since the
  // last run, and each run stores its own run_id so history is preserved.
  let context: IncidentContext | null;
  try {
    context = await deps.loadIncidentContext(attached.incidentId);
  } catch {
    return {
      kind: "failed",
      code: "database_error",
      message: MESSAGE.database_error,
    };
  }

  if (!context) {
    return {
      kind: "failed",
      code: "incident_missing",
      message: MESSAGE.incident_missing,
    };
  }

  const base = {
    kind: "processed" as const,
    incidentId: attached.incidentId,
    created: attached.created,
    alreadyLinked: attached.alreadyLinked,
    reportCount: attached.reportCount,
    distanceM: attached.distanceM,
  };

  try {
    const input = await deps.gather(context);
    const result = deps.score(input);
    const persisted = await deps.persist(
      attached.incidentId,
      deps.newRunId(),
      result,
    );

    if (!persisted.ok) {
      // The incident itself is complete and consistent — only the score is
      // missing, and re-processing will retry it.
      return { ...base, risk: null, scoringError: MESSAGE.scoring_failed };
    }

    return {
      ...base,
      risk: { score: result.totalScore, level: persisted.riskLevel },
    };
  } catch {
    return { ...base, risk: null, scoringError: MESSAGE.scoring_failed };
  }
}

export { MESSAGE as PROCESS_MESSAGE };
