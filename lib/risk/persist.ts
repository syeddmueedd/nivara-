import type { RiskLevel } from "@/lib/constants";
import type { RiskScoreResult } from "./engine";

/**
 * Writes a scoring run to the database.
 *
 * Delegates to `public.apply_risk_score`, which inserts every factor row and
 * updates the incident inside one transaction. Two separate REST calls could
 * half-succeed and leave an unexplained score or an explanation with no score;
 * one function call cannot.
 *
 * Only the service role may execute that function — the privilege is revoked
 * from `anon` and `authenticated`, so no browser can write a risk score even if
 * a policy were mis-authored later.
 *
 * The client is typed structurally so this module can be unit-tested with a
 * plain object and no Supabase dependency.
 */

/** Exactly the shape apply_risk_score reads out of its jsonb argument. */
export type RiskFactorPayload = {
  factor_key: string;
  factor_label: string;
  raw_value: string | null;
  weight: number;
  points: number;
  explanation: string;
};

export type RiskScoreWriter = {
  rpc(
    name: "apply_risk_score",
    args: {
      p_incident_id: string;
      p_run_id: string;
      p_total_score: number;
      p_factors: RiskFactorPayload[];
    },
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type PersistOutcome =
  | { ok: true; riskLevel: RiskLevel; runId: string; factorsWritten: number }
  | { ok: false; message: string };

export type PersistParams = {
  incidentId: string;
  /** Supplied by the caller so a run id can be logged before the write. */
  runId: string;
  result: RiskScoreResult;
};

export function toFactorPayload(result: RiskScoreResult): RiskFactorPayload[] {
  return result.factors.map((factor) => ({
    factor_key: factor.key,
    factor_label: factor.label,
    raw_value: factor.rawValue,
    weight: factor.weight,
    points: factor.points,
    explanation: factor.explanation,
  }));
}

export async function persistRiskScore(
  client: RiskScoreWriter,
  { incidentId, runId, result }: PersistParams,
): Promise<PersistOutcome> {
  if (result.factors.length === 0) {
    return { ok: false, message: "Refusing to store a scoring run with no factors." };
  }

  try {
    const { data, error } = await client.rpc("apply_risk_score", {
      p_incident_id: incidentId,
      p_run_id: runId,
      p_total_score: result.totalScore,
      p_factors: toFactorPayload(result),
    });

    if (error) {
      // The transaction rolled back; nothing partial was written.
      return { ok: false, message: "The risk score could not be saved." };
    }

    return {
      ok: true,
      // Trust the database's own band function over the caller's copy.
      riskLevel: (typeof data === "string" ? data : result.riskLevel) as RiskLevel,
      runId,
      factorsWritten: result.factors.length,
    };
  } catch {
    return { ok: false, message: "The risk score could not be saved." };
  }
}
