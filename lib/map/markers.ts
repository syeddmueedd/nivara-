import { RISK_LEVELS, type RiskLevel } from "@/lib/constants";

/**
 * Pure map helpers.
 *
 * Deliberately free of Leaflet and of the DOM, so coordinate validation and
 * marker styling can be unit-tested in Node. The map component consumes these;
 * it does not decide any of it.
 */

/**
 * Marker colours.
 *
 * Leaflet draws SVG and needs literal colour values, so these cannot be Tailwind
 * classes. They are the exact hex values of the `--color-risk-*` tokens in
 * app/globals.css, and a test reads that file and asserts they still match — if
 * the design tokens move, the test fails rather than the map quietly drifting.
 *
 * These are STATUS colours. They are never reused as series colours elsewhere,
 * and every marker ships with a text label in its popup and in the legend, so
 * risk is never communicated by colour alone.
 */
export const RISK_MARKER_COLOUR: Record<RiskLevel, string> = {
  low: "#047857",
  medium: "#b45309",
  high: "#c2410c",
  critical: "#be123c",
};

/**
 * Radius doubles as a secondary encoding of severity, so the map still reads
 * correctly for a colour-blind viewer or in greyscale print.
 */
export const RISK_MARKER_RADIUS: Record<RiskLevel, number> = {
  low: 6,
  medium: 7,
  high: 9,
  critical: 11,
};

export type MapIncident = {
  id: string;
  reference: string;
  title: string;
  riskLevel: RiskLevel;
  status: string;
  lat: number;
  lng: number;
  reportCount: number;
  areaName: string | null;
  city: string | null;
  lastReportedAt: string | null;
  isSimulated: boolean;
  /** Only ever set for the authority map. */
  href?: string;
};

export type MarkerStyle = {
  color: string;
  fillColor: string;
  radius: number;
  weight: number;
  fillOpacity: number;
};

export function markerStyleFor(level: RiskLevel): MarkerStyle {
  const colour = RISK_MARKER_COLOUR[level] ?? RISK_MARKER_COLOUR.low;
  return {
    color: colour,
    fillColor: colour,
    radius: RISK_MARKER_RADIUS[level] ?? RISK_MARKER_RADIUS.low,
    // A white ring keeps overlapping markers separable, per the mark spec.
    weight: 2,
    fillOpacity: 0.75,
  };
}

/**
 * A coordinate is renderable only if it is a finite number inside the valid
 * range and not the 0,0 null-island default. Anything else is dropped and
 * counted, never plotted at a wrong place.
 */
export function isRenderableCoordinate(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function isRiskLevel(value: unknown): value is RiskLevel {
  return typeof value === "string" && (RISK_LEVELS as readonly string[]).includes(value);
}

/** Split a list into what can be drawn and how much could not. */
export function partitionPlottable(incidents: MapIncident[]): {
  plottable: MapIncident[];
  droppedCount: number;
} {
  const plottable = incidents.filter((incident) =>
    isRenderableCoordinate(incident.lat, incident.lng),
  );
  return { plottable, droppedCount: incidents.length - plottable.length };
}

export type Bounds = [[number, number], [number, number]];

/** Bounding box of the plottable markers, or null when there are none. */
export function boundsOf(incidents: MapIncident[]): Bounds | null {
  const points = incidents.filter((incident) =>
    isRenderableCoordinate(incident.lat, incident.lng),
  );
  if (points.length === 0) return null;

  let minLat = points[0].lat;
  let maxLat = points[0].lat;
  let minLng = points[0].lng;
  let maxLng = points[0].lng;

  for (const point of points) {
    if (point.lat < minLat) minLat = point.lat;
    if (point.lat > maxLat) maxLat = point.lat;
    if (point.lng < minLng) minLng = point.lng;
    if (point.lng > maxLng) maxLng = point.lng;
  }

  return [
    [minLat, minLng],
    [maxLat, maxLng],
  ];
}

/** Mumbai, so an empty map still shows somewhere plausible for the demo. */
export const DEFAULT_CENTER: [number, number] = [19.076, 72.8777];
export const DEFAULT_ZOOM = 11;
export const SINGLE_MARKER_ZOOM = 16;

/**
 * OpenStreetMap's standard tile service, used the way its policy intends: a
 * human looking at a map. No bulk downloading, no prefetching, no scraping.
 * Attribution is required and is rendered by Leaflet's attribution control.
 *
 * https://operations.osmfoundation.org/policies/tiles/
 */
export const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const OSM_MAX_ZOOM = 19;
