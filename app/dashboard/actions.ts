"use server";

import { revalidatePath } from "next/cache";
import { requireAuthority } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { INCIDENT_STATUSES, type IncidentStatus } from "@/lib/constants";

export type UpdateStatusState = { error?: string; ok?: boolean } | undefined;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Changes an incident's status and appends one audit_log row, via the
 * `update_incident_status` database function (migration 011).
 *
 * Same two-client discipline as the report-processing routes: requireAuthority()
 * revalidates the caller's session and role against the database — never
 * anything a form could claim — before the privileged write is even attempted.
 * The write itself goes through the service-role client because audit_log has
 * no policy letting any authenticated role write to it directly; the database
 * function re-checks the actor's role again on its own, so a bug here can
 * never let a citizen's forged request through.
 */
export async function updateIncidentStatusAction(
  _prev: UpdateStatusState,
  formData: FormData,
): Promise<UpdateStatusState> {
  const session = await requireAuthority();

  const incidentId = String(formData.get("incident_id") ?? "").trim();
  const newStatus = String(formData.get("status") ?? "").trim() as IncidentStatus;
  const note = String(formData.get("note") ?? "").trim();

  if (!UUID_RE.test(incidentId)) {
    return { error: "That incident id is not valid." };
  }
  if (!(INCIDENT_STATUSES as readonly string[]).includes(newStatus)) {
    return { error: "That is not a recognised status." };
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { error: "Status updates are not configured." };
  }

  const { error } = await admin.rpc("update_incident_status", {
    p_incident_id: incidentId,
    p_new_status: newStatus,
    p_actor_id: session.userId,
    p_actor_role: session.profile.role,
    p_note: note || null,
  });

  if (error) {
    // The function raises one specific, expected error a user can trigger —
    // a missing note on resolve/reject — and it says so in its message.
    // Anything else (bad id, role check, connectivity) gets a generic reply.
    return {
      error: error.message.includes("A note is required")
        ? "Add a short note before marking this resolved or rejected."
        : "That status update could not be saved. Please try again.",
    };
  }

  revalidatePath(`/incidents/${incidentId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}
