"use client";

import { useActionState, useState } from "react";
import {
  updateIncidentStatusAction,
  type UpdateStatusState,
} from "@/app/dashboard/actions";
import { INCIDENT_STATUS_META, INCIDENT_STATUSES, type IncidentStatus } from "@/lib/constants";

/**
 * Authority-only. The page decides whether to render this at all — the
 * server action re-checks the role independently either way, so a form that
 * somehow reached a citizen's browser still could not do anything.
 */
export function StatusUpdateForm({
  incidentId,
  currentStatus,
}: {
  incidentId: string;
  currentStatus: IncidentStatus;
}) {
  const [state, dispatch, isPending] = useActionState<UpdateStatusState, FormData>(
    updateIncidentStatusAction,
    undefined,
  );
  const [selected, setSelected] = useState<IncidentStatus>(currentStatus);

  const needsNote = selected === "resolved" || selected === "rejected";
  const unchanged = selected === currentStatus;

  return (
    <form
      action={dispatch}
      className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-5"
    >
      <input type="hidden" name="incident_id" value={incidentId} />
      <h3 className="text-sm font-semibold text-slate-900">Update status</h3>
      <p className="mt-1 text-xs text-slate-500">
        Every change is recorded in the audit trail below.
      </p>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="block text-xs font-medium text-slate-600">
            New status
          </span>
          <select
            name="status"
            value={selected}
            onChange={(event) => setSelected(event.target.value as IncidentStatus)}
            disabled={isPending}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:opacity-60"
          >
            {INCIDENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {INCIDENT_STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          disabled={isPending || unchanged}
          className="rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-50"
        >
          {isPending ? "Saving…" : "Save status"}
        </button>
      </div>

      <label className="mt-3 block">
        <span className="text-xs font-medium text-slate-600">
          Note{needsNote ? " — required" : " (optional)"}
        </span>
        <textarea
          name="note"
          rows={2}
          required={needsNote}
          disabled={isPending}
          placeholder={
            needsNote
              ? "Say what was done, or why this is being rejected."
              : "Optional context for the audit trail."
          }
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:opacity-60"
        />
      </label>

      {state?.error && (
        <p role="alert" className="mt-3 text-sm text-risk-high">
          {state.error}
        </p>
      )}
      {state?.ok && !isPending && (
        <p className="mt-3 text-sm text-risk-low">Status updated.</p>
      )}
    </form>
  );
}
