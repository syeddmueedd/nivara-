"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { CircleMarker, Map as LeafletMap } from "leaflet";
import {
  DEFAULT_CENTER,
  OSM_ATTRIBUTION,
  OSM_MAX_ZOOM,
  OSM_TILE_URL,
  SINGLE_MARKER_ZOOM,
  isRenderableCoordinate,
} from "@/lib/map/markers";

/**
 * Drop a pin to set a report's location.
 *
 * The map is an *aid*, not the only way in: GPS and pasted coordinates still
 * work, and this stays in sync with both. Keyboard users can move the pin with
 * the arrow-key nudges below the map without ever touching the canvas, so the
 * feature is not pointer-only.
 *
 * Leaflet is dynamically imported inside the effect — it touches `window` at
 * module scope and would break server rendering.
 */
export function LocationPicker({
  lat,
  lng,
  onPick,
  disabled = false,
}: {
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
  disabled?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<CircleMarker | null>(null);
  const onPickRef = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Keep the latest callback without re-creating the map on every render.
  // Assigned in an effect, not during render: React reserves render for pure
  // computation, and a ref written mid-render can desync from what is painted.
  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const container = containerRef.current;
      if (!container) return;
      if ((container as { _leaflet_id?: number })._leaflet_id) return;

      try {
        const L = (await import("leaflet")).default;
        if (cancelled || !containerRef.current) return;

        const map = L.map(container, {
          center: DEFAULT_CENTER,
          zoom: 12,
          scrollWheelZoom: false,
          keyboard: true,
        });
        mapRef.current = map;

        L.tileLayer(OSM_TILE_URL, {
          attribution: OSM_ATTRIBUTION,
          maxZoom: OSM_MAX_ZOOM,
        }).addTo(map);

        map.on("click", (event: { latlng: { lat: number; lng: number } }) => {
          onPickRef.current(event.latlng.lat, event.latlng.lng);
        });

        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void init();

    return () => {
      cancelled = true;
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Reflect whatever the form currently holds, however it was set.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    if (!isRenderableCoordinate(lat, lng)) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const position: [number, number] = [lat as number, lng as number];

    void (async () => {
      const L = (await import("leaflet")).default;
      if (markerRef.current) {
        markerRef.current.setLatLng(position);
      } else {
        markerRef.current = L.circleMarker(position, {
          color: "#0891b2",
          fillColor: "#0891b2",
          fillOpacity: 0.85,
          radius: 9,
          weight: 3,
        }).addTo(map);
      }
      map.setView(position, Math.max(map.getZoom(), SINGLE_MARKER_ZOOM - 2));
    })();
  }, [lat, lng, ready]);

  function nudge(deltaLat: number, deltaLng: number) {
    if (!isRenderableCoordinate(lat, lng)) return;
    onPick((lat as number) + deltaLat, (lng as number) + deltaLng);
  }

  // ~5 m at the equator — a sensible fine adjustment on foot.
  const STEP = 0.00005;

  if (failed) {
    return (
      <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
        The map could not load. Your location can still be set with the button
        above or by pasting coordinates.
      </p>
    );
  }

  return (
    <div className="mt-3">
      <div
        ref={containerRef}
        className={`h-56 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm shadow-slate-900/[0.03] ${
          disabled ? "pointer-events-none opacity-60" : ""
        }`}
        role="application"
        aria-label="Map for choosing the drain location. Click to place a pin."
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <p className="text-xs text-slate-500">
          {isRenderableCoordinate(lat, lng)
            ? "Tap the map to move the pin, or nudge it:"
            : "Tap the map to drop a pin."}
        </p>
        {isRenderableCoordinate(lat, lng) && (
          <span className="flex gap-1">
            {(
              [
                ["N", STEP, 0],
                ["S", -STEP, 0],
                ["E", 0, STEP],
                ["W", 0, -STEP],
              ] as const
            ).map(([label, dLat, dLng]) => (
              <button
                key={label}
                type="button"
                disabled={disabled}
                onClick={() => nudge(dLat, dLng)}
                className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-50"
                aria-label={`Move the pin 5 metres ${
                  { N: "north", S: "south", E: "east", W: "west" }[label]
                }`}
              >
                {label}
              </button>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
