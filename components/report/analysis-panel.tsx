"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReportStatus } from "@/lib/constants";

type Step = "analysing" | "matching";

type PanelState =
  | { kind: "idle" }
  | { kind: "running"; step: Step }
  | { kind: "error"; message: string; retryable: boolean };

/**
 * Drives the two server-side steps a fresh report needs, in order:
 *
 *   1. POST /api/reports/:id/analyze   — vision analysis (Phase 6)
 *   2. POST /api/reports/:id/incident  — match or create an incident, then score
 *
 * Both endpoints are idempotent, so a duplicate request from a double-click, a
 * refresh, or React's development double-effect is harmless: the server answers
 * 409 or reports `already_linked` and this component simply refreshes.
 *
 * A failed analysis does not stop step 2 — a report the model could not read
 * still belongs in the authority queue.
 */
export function AnalysisPanel({
  reportId,
  status,
  hasIncident,
}: {
  reportId: string;
  status: ReportStatus;
  hasIncident: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<PanelState>({ kind: "idle" });
  const startedRef = useRef(false);

  const run = useCallback(async () => {
    const needsAnalysis = status === "submitted" || status === "analyzing";

    try {
      if (needsAnalysis) {
        setState({ kind: "running", step: "analysing" });
        const response = await fetch(`/api/reports/${reportId}/analyze`, {
          method: "POST",
        });

        // 409 = another run already handled it. Not an error.
        if (!response.ok && response.status !== 409) {
          const body: { message?: string } = await response.json().catch(() => ({}));
          setState({
            kind: "error",
            message: body.message ?? "Analysis could not be completed.",
            retryable: response.status !== 503,
          });
          router.refresh();
          return;
        }
      }

      setState({ kind: "running", step: "matching" });
      const incident = await fetch(`/api/reports/${reportId}/incident`, {
        method: "POST",
      });

      if (!incident.ok) {
        const body: { message?: string } = await incident.json().catch(() => ({}));
        setState({
          kind: "error",
          message: body.message ?? "This report could not be added to an incident.",
          retryable: incident.status !== 503,
        });
        router.refresh();
        return;
      }

      setState({ kind: "idle" });
      router.refresh();
    } catch {
      setState({
        kind: "error",
        message: "Could not reach the server. Check your connection.",
        retryable: true,
      });
    }
  }, [reportId, router, status]);

  useEffect(() => {
    // Auto-run once: a brand-new report, or an analysed one that has somehow not
    // reached an incident yet. The ref survives the development double-effect.
    const needsWork = status === "submitted" || !hasIncident;
    if (!needsWork || startedRef.current) return;
    startedRef.current = true;
    void run();
  }, [status, hasIncident, run]);

  if (status === "analyzed" && hasIncident && state.kind !== "error") return null;

  const running = state.kind === "running";

  return (
    <div className="relative mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5">
      {/* A faint diagonal scan while a step is actively running — suggests
          "reading", not a claim about the result. Purely decorative, so it's
          aria-hidden and adds nothing to the accessible name of this panel. */}
      {running && (
        <span
          aria-hidden
          className="nivara-scan-line pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-brand-200/40 via-brand-100/10 to-transparent"
        />
      )}

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Processing</h2>
          <p className="mt-1 text-sm text-slate-600">
            {running
              ? state.step === "analysing"
                ? "Reading the photo and extracting structured observations…"
                : "Checking for existing reports of this drain and scoring the incident…"
              : state.kind === "error"
                ? "Processing did not finish."
                : "Waiting to process this report."}
          </p>
        </div>

        {running ? (
          <span
            aria-live="polite"
            className="inline-flex items-center gap-2 rounded-xl bg-brand-50 px-3.5 py-2 text-sm font-medium text-brand-800"
          >
            <span className="size-2 animate-pulse rounded-full bg-brand-500" />
            {state.step === "analysing" ? "Analysing" : "Matching"}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void run()}
            className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
          >
            {state.kind === "error" ? "Try again" : "Process report"}
          </button>
        )}
      </div>

      {running && (
        <ol className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {(["analysing", "matching"] as const).map((step) => (
            <li
              key={step}
              className={
                state.step === step
                  ? "rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-800"
                  : "rounded-full px-2.5 py-1 text-slate-500"
              }
            >
              {step === "analysing" ? "AI analysis" : "Incident matching"}
            </li>
          ))}
        </ol>
      )}

      {state.kind === "error" && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-risk-medium-soft px-4 py-3 text-sm text-risk-medium"
        >
          {state.message}
          <span className="mt-1 block text-xs">
            Your report and photo are safe and unchanged.
          </span>
        </p>
      )}
    </div>
  );
}
