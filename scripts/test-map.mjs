#!/usr/bin/env node
/**
 * Phase 9 tests — Leaflet + OpenStreetMap map layer.
 *
 * Leaflet itself needs a DOM, so what is asserted here is everything the map
 * *decides*: which coordinates are safe to plot, how a risk level becomes a
 * marker, that the marker colours have not drifted from the design tokens, and
 * that no Mapbox dependency, variable or paid service crept back in.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadTs } from "./ts-loader.mjs";

const markers = loadTs("lib/map/markers.ts");
const { RISK_LEVELS } = loadTs("lib/constants.ts");

const incident = (over = {}) => ({
  id: "c0000000-0000-0000-0000-000000000001",
  reference: "NIV-2026-00001",
  title: "Blocked drain · Near the bus stop",
  riskLevel: "high",
  status: "submitted",
  lat: 19.1136,
  lng: 72.8697,
  reportCount: 2,
  areaName: "Ward 42",
  city: "Mumbai",
  lastReportedAt: "2026-08-16T10:00:00Z",
  isSimulated: false,
  ...over,
});

/* ========================================================================== */
/*  No Mapbox, no paid service                                                */
/* ========================================================================== */

test("Mapbox is gone from every source file and from the environment", () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx|mjs|json)$/.test(entry.name)) continue;
      // Excluded by directory + filename, not a joined path string: a
      // literal "scripts/test-map.mjs" check never matches on Windows,
      // where join() yields "scripts\test-map.mjs" — that let this file's
      // own forbidden-string checks flag themselves as a violation.
      if (dir === "scripts" && entry.name === "test-map.mjs") continue;

      const source = readFileSync(full, "utf8");
      // The map component's own header says "No Mapbox" — that is allowed.
      const mentions = source.match(/mapbox/gi) ?? [];
      const explanatory = source.match(/No Mapbox, no token, no account/gi) ?? [];
      if (mentions.length > explanatory.length) offenders.push(full);
      if (/NEXT_PUBLIC_MAPBOX_TOKEN/.test(source)) offenders.push(`${full} (env var)`);
    }
  };
  for (const root of ["app", "components", "lib", "scripts"]) walk(root);

  assert.deepEqual(offenders, []);

  const envExample = readFileSync(".env.example", "utf8");
  assert.doesNotMatch(envExample, /MAPBOX/i, ".env.example still names a Mapbox token");

  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const name of Object.keys(allDeps)) {
    assert.doesNotMatch(name, /mapbox/i, `${name} is a Mapbox package`);
  }
  assert.ok(allDeps.leaflet, "leaflet must be a runtime dependency");
  assert.equal(
    allDeps["react-leaflet"],
    undefined,
    "react-leaflet was deliberately not added — Leaflet is driven directly",
  );
});

test("the basemap is OpenStreetMap and attribution is present", () => {
  assert.match(markers.OSM_TILE_URL, /tile\.openstreetmap\.org/);
  assert.match(markers.OSM_ATTRIBUTION, /OpenStreetMap/);
  assert.match(markers.OSM_ATTRIBUTION, /openstreetmap\.org\/copyright/);
  assert.ok(markers.OSM_MAX_ZOOM <= 19, "do not request zoom levels OSM does not serve");

  // Attribution must actually be handed to the tile layer, not just defined.
  for (const file of [
    "components/map/incident-map.tsx",
    "components/map/location-picker.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /attribution: OSM_ATTRIBUTION/, `${file} must attribute OSM`);
    assert.doesNotMatch(source, /detectRetina/, `${file} must not double tile requests`);
  }
});

/* ========================================================================== */
/*  Coordinate handling                                                       */
/* ========================================================================== */

test("only genuinely renderable coordinates are plotted", () => {
  assert.equal(markers.isRenderableCoordinate(19.1136, 72.8697), true);
  assert.equal(markers.isRenderableCoordinate(-90, -180), true);
  assert.equal(markers.isRenderableCoordinate(90, 180), true);

  assert.equal(markers.isRenderableCoordinate(0, 0), false, "null island is not a place");
  assert.equal(markers.isRenderableCoordinate(91, 0), false);
  assert.equal(markers.isRenderableCoordinate(0, 181), false);
  assert.equal(markers.isRenderableCoordinate(Number.NaN, 10), false);
  assert.equal(markers.isRenderableCoordinate(Infinity, 10), false);
  assert.equal(markers.isRenderableCoordinate(null, 10), false);
  assert.equal(markers.isRenderableCoordinate(undefined, undefined), false);
  assert.equal(markers.isRenderableCoordinate("19.1", "72.8"), false, "strings are not numbers");
});

test("unplottable incidents are counted, never silently dropped", () => {
  const list = [
    incident({ id: "a" }),
    incident({ id: "b", lat: null }),
    incident({ id: "c", lat: 0, lng: 0 }),
    incident({ id: "d", lng: 999 }),
  ];
  const { plottable, droppedCount } = markers.partitionPlottable(list);

  assert.equal(plottable.length, 1);
  assert.equal(plottable[0].id, "a");
  assert.equal(droppedCount, 3, "the UI shows this count so nothing vanishes quietly");
});

test("bounds cover every plottable marker and ignore the rest", () => {
  assert.equal(markers.boundsOf([]), null);
  assert.equal(markers.boundsOf([incident({ lat: null })]), null);

  const bounds = markers.boundsOf([
    incident({ id: "a", lat: 19.0, lng: 72.8 }),
    incident({ id: "b", lat: 19.2, lng: 72.9 }),
    incident({ id: "c", lat: 0, lng: 0 }),
  ]);
  assert.deepEqual(bounds, [
    [19.0, 72.8],
    [19.2, 72.9],
  ]);
});

/* ========================================================================== */
/*  Risk indicators                                                           */
/* ========================================================================== */

test("every risk level has a marker style, and severity also changes size", () => {
  const radii = [];
  for (const level of RISK_LEVELS) {
    const style = markers.markerStyleFor(level);
    assert.match(style.color, /^#[0-9a-f]{6}$/i, `${level} colour`);
    assert.equal(style.color, style.fillColor);
    assert.ok(style.radius > 0);
    assert.equal(style.weight, 2, "the white ring keeps overlapping markers separable");
    radii.push(style.radius);
  }
  // Radius is a secondary encoding, so the map still reads in greyscale.
  assert.deepEqual(radii, [...radii].sort((a, b) => a - b));
  assert.notEqual(radii[0], radii[radii.length - 1]);

  const colours = RISK_LEVELS.map((level) => markers.markerStyleFor(level).color);
  assert.equal(new Set(colours).size, RISK_LEVELS.length, "each level is distinct");
});

test("marker colours still match the risk design tokens", () => {
  // If someone edits app/globals.css, this fails rather than letting the map
  // drift away from every badge and bar in the rest of the product.
  const css = readFileSync("app/globals.css", "utf8");
  for (const level of RISK_LEVELS) {
    const match = css.match(new RegExp(`--color-risk-${level}:\\s*(#[0-9a-fA-F]{6});`));
    assert.ok(match, `--color-risk-${level} not found in globals.css`);
    assert.equal(
      markers.RISK_MARKER_COLOUR[level].toLowerCase(),
      match[1].toLowerCase(),
      `marker colour for ${level} has drifted from the design token`,
    );
  }
});

test("an unknown risk level degrades instead of throwing", () => {
  const style = markers.markerStyleFor("nonsense");
  assert.equal(style.color, markers.RISK_MARKER_COLOUR.low);
  assert.equal(markers.isRiskLevel("critical"), true);
  assert.equal(markers.isRiskLevel("urgent"), false);
  assert.equal(markers.isRiskLevel(null), false);
});

/* ========================================================================== */
/*  The privacy split                                                         */
/* ========================================================================== */

test("the public map reads the fuzzed view and links nowhere", () => {
  const source = readFileSync("lib/incidents/map-queries.ts", "utf8");

  // Strip line comments first: the source explains *why* there is no href, and
  // the assertion below is about code, not prose.
  const stripComments = (text) => text.replace(/^\s*\/\/.*$/gm, "");

  const publicFn = stripComments(
    source.slice(
      source.indexOf("export async function listPublicIncidents"),
      source.indexOf("export async function listAuthorityIncidents"),
    ),
  );
  assert.match(publicFn, /from\("public_incidents"\)/, "public map must use the view");
  assert.match(publicFn, /approx_lat/);
  assert.doesNotMatch(publicFn, /\.select\([^)]*\blat\b[^)]*\)/, "no exact latitude");
  assert.doesNotMatch(publicFn, /href:/, "public popups must not link into RLS-protected pages");

  const authorityFn = stripComments(
    source.slice(source.indexOf("export async function listAuthorityIncidents")),
  );
  assert.match(authorityFn, /from\("incidents"\)/, "authority map reads the table under RLS");
  assert.match(authorityFn, /href: `\/incidents\//, "authority popups link through");
});

test("neither map page bypasses the caller's own client", () => {
  for (const file of ["app/map/page.tsx", "app/dashboard/page.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /createAdminClient/, `${file} must not use the service role`);
    assert.doesNotMatch(source, /SERVICE_ROLE/, `${file} must not name the service key`);
  }
  const queries = readFileSync("lib/incidents/map-queries.ts", "utf8");
  assert.doesNotMatch(queries, /createAdminClient/);
  assert.match(queries, /@\/lib\/supabase\/server/, "reads go through the caller's client");

  // The authority map is behind requireAuthority; the public map is not gated.
  assert.match(readFileSync("app/dashboard/page.tsx", "utf8"), /requireAuthority/);
});

test("map popups are built as DOM nodes, not interpolated HTML", () => {
  const source = readFileSync("components/map/incident-map.tsx", "utf8");
  // Titles carry citizen-supplied landmark text; string HTML would be injectable.
  assert.match(source, /createElement/);
  assert.match(source, /textContent/);
  assert.doesNotMatch(
    source,
    /innerHTML\s*=\s*[`'"][^`'"]*\$\{/,
    "no template-interpolated innerHTML",
  );
});
