"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CircleMarker, Map as LeafletMap } from "leaflet";
import { RISK_LEVELS, RISK_META, type RiskLevel } from "@/lib/constants";
import { IconMapPin } from "@/components/icons";
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  OSM_ATTRIBUTION,
  OSM_MAX_ZOOM,
  OSM_TILE_URL,
  RISK_MARKER_COLOUR,
  RISK_MARKER_RADIUS,
  SINGLE_MARKER_ZOOM,
  boundsOf,
  markerStyleFor,
  partitionPlottable,
  type MapIncident,
} from "@/lib/map/markers";

/**
 * Leaflet + OpenStreetMap incident map. No Mapbox, no token, no account.
 *
 * Leaflet is loaded with a dynamic import inside an effect because it touches
 * `window` at module scope and would break server rendering. Markers are
 * `circleMarker`s rather than the default pin: pure SVG, so there are no icon
 * assets to resolve through the bundler, and the risk colour comes for free.
 *
 * Accessibility: the map itself is keyboard-pannable (Leaflet's own handling),
 * and every marker also appears in the list beneath it. That list is real
 * buttons — tab to one, press Enter, and the map flies to that incident and
 * opens its popup. Screen-reader users and keyboard users get the same data
 * without needing to hit an SVG circle with a pointer.
 *
 * Tile usage follows the OSM tile policy: ordinary interactive viewing, no
 * prefetching, no retina double-fetching, attribution always visible.
 */

type IncidentMapProps = {
  incidents: MapIncident[];
  /** `public` gets coarse positions and no links; `authority` links through. */
  mode: "public" | "authority";
  heightClass?: string;
};

type Status = "loading" | "ready" | "error";

export function IncidentMap({
  incidents,
  mode,
  heightClass = "h-[420px] sm:h-[540px]",
}: IncidentMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<Map<string, CircleMarker>>(new Map());
  const [status, setStatus] = useState<Status>("loading");

  // Memoized on `incidents` alone: partitionPlottable() otherwise returns a
  // fresh array every render, and that unstable identity sat in the effect's
  // dependency list below. setStatus("ready") inside init() triggered a
  // re-render, which produced a new `plottable` reference, which re-ran the
  // effect and tore the map down mid-flight — right as fitBounds()'s zoom
  // animation had a pending transitionend callback. That callback then fired
  // against a map whose pane had already been removed, which is the exact
  // "Cannot read properties of undefined (reading '_leaflet_pos')" crash.
  // Keeping this identity stable across renders that don't actually change
  // the incident list removes the spurious teardown/rebuild entirely.
  const { plottable, droppedCount } = useMemo(
    () => partitionPlottable(incidents),
    [incidents],
  );

  useEffect(() => {
    let cancelled = false;
    // Captured now: by cleanup time the ref may already point elsewhere.
    const markers = markersRef.current;

    async function init() {
      const container = containerRef.current;
      if (!container) return;

      // React's development double-effect can run this twice before the first
      // cleanup lands. Leaflet marks a container it owns; bail if it already did.
      if ((container as { _leaflet_id?: number })._leaflet_id) return;

      try {
        const L = (await import("leaflet")).default;
        if (cancelled || !containerRef.current) return;

        const map = L.map(container, {
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          // Not hijacking the page scroll is worth more than wheel zooming.
          scrollWheelZoom: false,
          keyboard: true,
        });
        mapRef.current = map;

        L.tileLayer(OSM_TILE_URL, {
          attribution: OSM_ATTRIBUTION,
          maxZoom: OSM_MAX_ZOOM,
        }).addTo(map);

        for (const incident of plottable) {
          const marker = L.circleMarker([incident.lat, incident.lng], {
            ...markerStyleFor(incident.riskLevel),
            // The marker still carries its own accessible name for pointer users.
            interactive: true,
          }).addTo(map);

          // autoPan off: we move the viewport ourselves in focusIncident().
          // Letting Leaflet pan for the popup *during* a flyTo animation is what
          // produces the classic "_leaflet_pos of undefined" crash.
          marker.bindPopup(() => buildPopup(incident, mode), { autoPan: false });

          // Hover glow: purely a `setStyle` call on the marker Leaflet already
          // owns — never touches the map's panes, transforms or position, so
          // it cannot reintroduce the crash the memoization above guards
          // against. Reset uses the incident's own base style, not a guess.
          const baseStyle = markerStyleFor(incident.riskLevel);
          marker.on("mouseover", () => {
            marker.setStyle({ radius: baseStyle.radius + 3, fillOpacity: 0.95 });
          });
          marker.on("mouseout", () => {
            marker.setStyle({ radius: baseStyle.radius, fillOpacity: baseStyle.fillOpacity });
          });

          markers.set(incident.id, marker);
        }

        const bounds = boundsOf(plottable);
        if (bounds) {
          if (plottable.length === 1) {
            map.setView([plottable[0].lat, plottable[0].lng], SINGLE_MARKER_ZOOM);
          } else {
            map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
          }
        }

        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    }

    void init();

    return () => {
      cancelled = true;
      markers.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Rebuilding on a new incident list is correct and cheap at this scale.
  }, [incidents, mode, plottable]);

  function focusIncident(id: string) {
    const marker = markersRef.current.get(id);
    const map = mapRef.current;
    if (!marker || !map) return;
    // Open only once the fly animation has settled, so the popup never asks the
    // map for a pane position that is still mid-transform.
    map.once("moveend", () => marker.openPopup());
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 15), { duration: 0.4 });
  }

  return (
    <div>
      {plottable.length > 0 && (
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-2 animate-ping rounded-full bg-brand-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-brand-500" />
            </span>
            {plottable.length} live signal{plottable.length === 1 ? "" : "s"}
          </span>
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-slate-200 shadow-sm shadow-slate-900/[0.03]">
        <div
          ref={containerRef}
          className={`w-full bg-slate-100 ${heightClass}`}
          role="application"
          aria-label={
            mode === "public"
              ? "Map of reported drainage incidents, positions rounded for privacy"
              : "Map of drainage incidents with operational coordinates"
          }
        />

        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100">
            <p className="text-sm text-slate-500">Loading map…</p>
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-50 px-6">
            <p role="alert" className="text-center text-sm text-slate-600">
              The map could not be loaded. The incident list below still works.
            </p>
          </div>
        )}

        {status === "ready" && plottable.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85 px-6 text-center">
            <span
              aria-hidden
              className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-600"
            >
              <IconMapPin className="size-5" />
            </span>
            <p className="text-sm font-medium text-slate-700">All quiet here</p>
            <p className="max-w-xs text-sm text-slate-500">
              No incidents to show yet. As soon as a drain is reported it appears
              here.
            </p>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------ legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
          Risk
        </span>
        {RISK_LEVELS.map((level) => (
          <span key={level} className="flex items-center gap-1.5 text-xs text-slate-600">
            <span
              aria-hidden
              className="inline-block rounded-full ring-2 ring-white"
              style={{
                width: RISK_MARKER_RADIUS[level as RiskLevel],
                height: RISK_MARKER_RADIUS[level as RiskLevel],
                backgroundColor: RISK_MARKER_COLOUR[level as RiskLevel],
              }}
            />
            {RISK_META[level as RiskLevel].label}
          </span>
        ))}
      </div>

      {droppedCount > 0 && (
        <p className="mt-2 text-xs text-risk-medium">
          {droppedCount} incident{droppedCount === 1 ? "" : "s"} could not be placed
          because {droppedCount === 1 ? "its" : "their"} coordinates are missing or
          invalid.
        </p>
      )}

      {/* ------------------------------------------ keyboard-accessible list */}
      {plottable.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-semibold text-slate-900">
            {plottable.length} incident{plottable.length === 1 ? "" : "s"} on this map
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 shadow-sm shadow-slate-900/[0.03]">
            {plottable.map((incident) => (
              <li key={incident.id}>
                <button
                  type="button"
                  onClick={() => focusIncident(incident.id)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: RISK_MARKER_COLOUR[incident.riskLevel] }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {incident.title}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {RISK_META[incident.riskLevel].label} risk ·{" "}
                      {incident.reportCount} report
                      {incident.reportCount === 1 ? "" : "s"}
                      {incident.areaName ? ` · ${incident.areaName}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-slate-500">
                    {incident.reference}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * Popups are built as DOM nodes with textContent, never as an HTML string.
 * Incident titles contain citizen-supplied landmark text, so string
 * interpolation here would be an injection hole.
 */
function buildPopup(incident: MapIncident, mode: "public" | "authority"): HTMLElement {
  const root = document.createElement("div");
  root.className = "min-w-52 space-y-1";

  const reference = document.createElement("p");
  reference.style.fontFamily = "ui-monospace, monospace";
  reference.style.fontSize = "11px";
  reference.style.color = "#64748b";
  reference.textContent = incident.reference;
  root.appendChild(reference);

  const title = document.createElement("p");
  title.style.fontWeight = "600";
  title.style.margin = "2px 0";
  title.textContent = incident.title;
  root.appendChild(title);

  const risk = document.createElement("p");
  risk.style.margin = "0";
  // Colour is never the only signal — the level is written out.
  risk.innerHTML = "";
  const swatch = document.createElement("span");
  swatch.setAttribute("aria-hidden", "true");
  swatch.style.display = "inline-block";
  swatch.style.width = "8px";
  swatch.style.height = "8px";
  swatch.style.borderRadius = "9999px";
  swatch.style.marginRight = "6px";
  swatch.style.background = RISK_MARKER_COLOUR[incident.riskLevel];
  risk.appendChild(swatch);
  risk.appendChild(
    document.createTextNode(
      `${RISK_META[incident.riskLevel].label} risk · ${incident.reportCount} report${
        incident.reportCount === 1 ? "" : "s"
      }`,
    ),
  );
  root.appendChild(risk);

  const meta = document.createElement("p");
  meta.style.margin = "2px 0 0";
  meta.style.fontSize = "12px";
  meta.style.color = "#64748b";
  const place = [incident.areaName, incident.city].filter(Boolean).join(", ");
  meta.textContent = [
    place || null,
    incident.status.replace(/_/g, " "),
    incident.lastReportedAt
      ? new Date(incident.lastReportedAt).toLocaleDateString()
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  root.appendChild(meta);

  if (incident.isSimulated) {
    const simulated = document.createElement("p");
    simulated.style.margin = "4px 0 0";
    simulated.style.fontSize = "11px";
    simulated.style.color = "#b45309";
    simulated.textContent = "Simulated demonstration record";
    root.appendChild(simulated);
  }

  if (mode === "public") {
    const note = document.createElement("p");
    note.style.margin = "6px 0 0";
    note.style.fontSize = "11px";
    note.style.color = "#94a3b8";
    note.textContent = "Position rounded to protect the reporter.";
    root.appendChild(note);
  } else if (incident.href) {
    const link = document.createElement("a");
    link.href = incident.href;
    link.textContent = "Open incident →";
    link.style.display = "inline-block";
    link.style.marginTop = "6px";
    link.style.fontWeight = "600";
    link.style.color = "#0e7490";
    root.appendChild(link);
  }

  return root;
}
