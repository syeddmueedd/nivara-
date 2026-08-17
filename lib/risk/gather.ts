import {
  DUPLICATE_RADIUS_METRES,
  DUPLICATE_WINDOW_HOURS,
  RECURRENCE_RADIUS_METRES,
  RECURRENCE_WINDOW_DAYS,
  RISK_LEVELS,
  type BlockageSeverity,
  type EvidenceQuality,
  type RiskLevel,
} from "@/lib/constants";
import { distanceMetres } from "@/lib/reports/geo";
import type { RiskInput } from "./engine";

/**
 * Collects everything the engine needs from the database.
 *
 * Deliberately separate from `computeRiskScore`, which stays pure: gathering
 * touches the clock and the database, scoring does not. `now` is a parameter so
 * a scoring run is reproducible in a test.
 *
 * Spatial matching is a bounding-box prefilter in SQL followed by an exact
 * haversine in JavaScript — the same formula as `public.distance_metres()`. No
 * PostGIS, no new dependency, and the maths is identical on both sides.
 */

export type RiskGatherParams = {
  lat: number;
  lng: number;
  /** The report whose AI observation represents this incident. */
  primaryReportId: string;
  /** Ward, when the report has been matched to one. */
  areaId: string | null;
  /** Excluded from the recurrence count so an incident cannot recur on itself. */
  excludeIncidentId?: string | null;
  now: Date;
};

/** Minimal structural type — keeps this module testable with a fake client. */
export type RiskDataSource = {
  from(table: string): {
    select(columns: string): RiskQuery;
  };
};

type RiskQuery = {
  eq(column: string, value: unknown): RiskQuery;
  neq(column: string, value: unknown): RiskQuery;
  gte(column: string, value: unknown): RiskQuery;
  lte(column: string, value: unknown): RiskQuery;
  maybeSingle(): PromiseLike<{ data: Record<string, unknown> | null }>;
  then<T>(
    onfulfilled: (value: { data: Record<string, unknown>[] | null }) => T,
  ): PromiseLike<T>;
};

/** Degrees of latitude per metre. Longitude additionally scales with cos(lat). */
const DEG_PER_METRE_LAT = 1 / 111_320;

function boundingBox(lat: number, lng: number, radiusMetres: number) {
  const latDelta = radiusMetres * DEG_PER_METRE_LAT;
  // Guard the pole case where cos(lat) approaches zero.
  const cos = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const lngDelta = latDelta / cos;
  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lngDelta,
    maxLng: lng + lngDelta,
  };
}

export async function gatherRiskInput(
  client: RiskDataSource,
  params: RiskGatherParams,
): Promise<RiskInput> {
  const [observation, supportingReportCount, priorResolvedIncidents, area] =
    await Promise.all([
      loadObservation(client, params.primaryReportId),
      countSupportingReports(client, params),
      countPriorResolvedIncidents(client, params),
      loadArea(client, params.areaId),
    ]);

  return { observation, supportingReportCount, priorResolvedIncidents, area };
}

async function loadObservation(client: RiskDataSource, reportId: string) {
  const { data } = await client
    .from("ai_observations")
    .select(
      "blockage_severity, water_accumulation_visible, evidence_quality, confidence, analysis_error, raw_response",
    )
    .eq("report_id", reportId)
    .maybeSingle();

  // A failed analysis is treated exactly like no analysis: no points, and the
  // engine says so in its explanation.
  if (!data || data.analysis_error) return null;

  return {
    blockageSeverity: (data.blockage_severity as BlockageSeverity | null) ?? null,
    waterAccumulationVisible:
      typeof data.water_accumulation_visible === "boolean"
        ? data.water_accumulation_visible
        : null,
    evidenceQuality: (data.evidence_quality as EvidenceQuality | null) ?? null,
    confidence: typeof data.confidence === "number" ? data.confidence : null,
    recommendedPriority: readRecommendedPriority(data.raw_response),
  };
}

/** Advisory value stored by Phase 6 inside raw_response. Reference only. */
function readRecommendedPriority(raw: unknown): RiskLevel | null {
  if (!raw || typeof raw !== "object") return null;
  const analysis = (raw as { analysis?: unknown }).analysis;
  if (!analysis || typeof analysis !== "object") return null;
  const value = (analysis as { recommended_priority?: unknown }).recommended_priority;
  return typeof value === "string" && (RISK_LEVELS as readonly string[]).includes(value)
    ? (value as RiskLevel)
    : null;
}

async function countSupportingReports(
  client: RiskDataSource,
  params: RiskGatherParams,
): Promise<number> {
  const box = boundingBox(params.lat, params.lng, DUPLICATE_RADIUS_METRES);
  const since = new Date(
    params.now.getTime() - DUPLICATE_WINDOW_HOURS * 3600_000,
  ).toISOString();

  const { data } = await client
    .from("reports")
    .select("id, lat, lng")
    .gte("created_at", since)
    .gte("lat", box.minLat)
    .lte("lat", box.maxLat)
    .gte("lng", box.minLng)
    .lte("lng", box.maxLng);

  return countWithinRadius(data, params, DUPLICATE_RADIUS_METRES);
}

async function countPriorResolvedIncidents(
  client: RiskDataSource,
  params: RiskGatherParams,
): Promise<number> {
  const box = boundingBox(params.lat, params.lng, RECURRENCE_RADIUS_METRES);
  const since = new Date(
    params.now.getTime() - RECURRENCE_WINDOW_DAYS * 86_400_000,
  ).toISOString();

  let query = client
    .from("incidents")
    .select("id, lat, lng")
    .eq("status", "resolved")
    .gte("resolved_at", since)
    .gte("lat", box.minLat)
    .lte("lat", box.maxLat)
    .gte("lng", box.minLng)
    .lte("lng", box.maxLng);

  if (params.excludeIncidentId) query = query.neq("id", params.excludeIncidentId);

  const { data } = await query;
  return countWithinRadius(data, params, RECURRENCE_RADIUS_METRES);
}

function countWithinRadius(
  rows: Record<string, unknown>[] | null,
  params: RiskGatherParams,
  radiusMetres: number,
): number {
  if (!rows) return 0;
  return rows.filter((row) => {
    const lat = row.lat;
    const lng = row.lng;
    if (typeof lat !== "number" || typeof lng !== "number") return false;
    return distanceMetres(params.lat, params.lng, lat, lng) <= radiusMetres;
  }).length;
}

async function loadArea(client: RiskDataSource, areaId: string | null) {
  if (!areaId) return null;

  const { data } = await client
    .from("area_context")
    .select("name, drainage_density_score, historical_waterlogging_score")
    .eq("id", areaId)
    .maybeSingle();

  if (!data) return null;

  return {
    name: typeof data.name === "string" ? data.name : "this ward",
    drainageDensityScore: Number(data.drainage_density_score ?? 0),
    historicalWaterloggingScore: Number(data.historical_waterlogging_score ?? 0),
  };
}
