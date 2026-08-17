import { createClient } from "@/lib/supabase/server";
import { isRenderableCoordinate, isRiskLevel, type MapIncident } from "@/lib/map/markers";

/**
 * Data for the two maps. The privacy split is enforced by the database, not by
 * this file choosing to round something.
 *
 *   public    → public.public_incidents, whose approx_lat/approx_lng are STORED
 *               GENERATED columns rounded to ~110 m. `anon` holds column-level
 *               SELECT on exactly those and is refused `incidents.lat`.
 *   authority → public.incidents directly, where RLS admits authority/admin
 *               users and nobody else.
 *
 * Neither function widens what its caller is allowed to see; both read through
 * the caller's own client.
 */

const MAP_LIMIT = 300;

export async function listPublicIncidents(): Promise<MapIncident[]> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("public_incidents")
    .select(
      "id, reference, title, risk_level, status, approx_lat, approx_lng, report_count, area_name, city, last_reported_at, is_simulated",
    )
    .order("last_reported_at", { ascending: false })
    .limit(MAP_LIMIT);

  return (data ?? []).flatMap((row) => {
    if (!row.id || !isRiskLevel(row.risk_level)) return [];
    if (!isRenderableCoordinate(row.approx_lat, row.approx_lng)) return [];

    return [
      {
        id: row.id,
        reference: row.reference ?? "—",
        title: row.title ?? "Blocked drain",
        riskLevel: row.risk_level,
        status: row.status ?? "submitted",
        lat: row.approx_lat as number,
        lng: row.approx_lng as number,
        reportCount: row.report_count ?? 1,
        areaName: row.area_name,
        city: row.city,
        lastReportedAt: row.last_reported_at,
        isSimulated: row.is_simulated ?? false,
        // Deliberately no href: /incidents/[id] is RLS-protected, so a public
        // click would bounce to login or 404. The popup carries the summary.
      },
    ];
  });
}

export async function listAuthorityIncidents(): Promise<MapIncident[]> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("incidents")
    .select(
      "id, reference, title, risk_level, status, lat, lng, report_count, last_reported_at, is_simulated, area_context ( name, city )",
    )
    .order("risk_score", { ascending: false })
    .limit(MAP_LIMIT);

  return (data ?? []).flatMap((row) => {
    if (!isRiskLevel(row.risk_level)) return [];
    if (!isRenderableCoordinate(row.lat, row.lng)) return [];

    const area = Array.isArray(row.area_context)
      ? (row.area_context[0] ?? null)
      : ((row.area_context as { name: string; city: string } | null) ?? null);

    return [
      {
        id: row.id,
        reference: row.reference,
        title: row.title,
        riskLevel: row.risk_level,
        status: row.status,
        lat: row.lat,
        lng: row.lng,
        reportCount: row.report_count,
        areaName: area?.name ?? null,
        city: area?.city ?? null,
        lastReportedAt: row.last_reported_at,
        isSimulated: row.is_simulated,
        href: `/incidents/${row.id}`,
      },
    ];
  });
}
