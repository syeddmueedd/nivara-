#!/usr/bin/env node
/**
 * Phase 12 tests — polish, production readiness, security headers, and the
 * route-level loading/error/not-found coverage Next.js expects.
 *
 * Most of Phase 12 is markup and copy, not pure logic, so — matching the
 * house style set by Phase 9's basemap-service exclusion test and Phase 11's
 * SQL-safety checks — these are source-level assertions over the real files
 * rather than a rendered-DOM test. They catch the two things that matter
 * most for a one-pass polish phase: a config regressing silently, and a
 * route-convention file existing but with the wrong shape (missing "use
 * client", wrong export, etc).
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (path) => readFileSync(path, "utf8");

/* ========================================================================== */
/*  Security headers (next.config.ts)                                         */
/* ========================================================================== */

test("next.config.ts declares the expected security headers", () => {
  const config = read("next.config.ts");

  assert.match(config, /async headers\(\)/, "headers() must be defined");
  for (const key of [
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Strict-Transport-Security",
    "Content-Security-Policy",
  ]) {
    assert.ok(config.includes(key), `next.config.ts is missing the ${key} header`);
  }
});

test("the Permissions-Policy still allows geolocation for this origin", () => {
  // The report form's "Use my current location" button depends on it — a
  // blanket geolocation=() would silently break a working feature.
  const config = read("next.config.ts");
  assert.match(config, /geolocation=\(self\)/);
});

test("the CSP directive list never adds upgrade-insecure-requests", () => {
  // Verified by hand against a running `next start` on plain HTTP: this
  // directive forces the browser to upgrade every same-origin request —
  // including Next.js's own Link prefetches — to https, which breaks
  // `npm run dev`/`npm start` on http://localhost with
  // ERR_SSL_PROTOCOL_ERROR. Strict-Transport-Security already covers the
  // real https deployment, so this directive would only cost the local
  // beginner-developer workflow this project is built around.
  //
  // Checked against non-comment lines only — the explanation above (and in
  // next.config.ts itself) is allowed to name the directive in prose.
  const codeLines = read("next.config.ts")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  assert.doesNotMatch(codeLines, /upgrade-insecure-requests/);
});

test("the Content-Security-Policy allows OpenStreetMap tiles and Supabase, and blocks framing", () => {
  const config = read("next.config.ts");
  assert.match(config, /https:\/\/\*\.tile\.openstreetmap\.org/, "CSP must allow OSM tiles");
  assert.match(config, /https:\/\/\*\.supabase\.co/, "CSP must allow the Supabase project domain");
  assert.match(config, /frame-ancestors 'none'/, "CSP must deny framing");
  assert.match(config, /object-src 'none'/);
  assert.match(config, /base-uri 'self'/);
});

test("next.config.ts still exports a plain NextConfig — no headers accidentally became the default export shape", () => {
  const config = read("next.config.ts");
  assert.match(config, /export default nextConfig;/);
});

test("script-src only adds 'unsafe-eval' outside production (axe/dev-console finding)", () => {
  // React dev mode calls eval() for component-stack/hot-reload machinery and
  // is blocked outright by a strict script-src, filling the console with
  // "eval() is not supported" errors. React never calls eval() in
  // production, so the relaxation must be conditional, not global.
  const config = read("next.config.ts");
  assert.match(config, /NODE_ENV === "production"/, "the unsafe-eval relaxation must be conditional on NODE_ENV");
  assert.match(config, /'unsafe-eval'/, "dev script-src must include 'unsafe-eval'");
  // The production branch must NOT include unsafe-eval.
  const prodBranch = config.match(/NODE_ENV === "production"\s*\?\s*("[^"]*")/);
  assert.ok(prodBranch, "could not find the production script-src branch");
  assert.doesNotMatch(prodBranch[1], /unsafe-eval/, "production script-src must not include 'unsafe-eval'");
});

/* ========================================================================== */
/*  Route-convention files Next.js expects for production readiness           */
/* ========================================================================== */

const CLIENT_BOUNDARY_FILES = ["app/error.tsx", "app/global-error.tsx"];

test("error boundaries exist and are Client Components", () => {
  for (const path of CLIENT_BOUNDARY_FILES) {
    assert.ok(existsSync(path), `${path} is missing`);
    const source = read(path);
    assert.match(source, /^"use client";/, `${path} must start with "use client"`);
    assert.match(source, /reset: \(\) => void/, `${path} must accept Next's reset() prop`);
  }
});

test("global-error.tsx renders its own <html>/<body> (it replaces the root layout)", () => {
  const source = read("app/global-error.tsx");
  assert.match(source, /<html/);
  assert.match(source, /<body/);
});

test("error boundaries never echo the raw error message to the screen", () => {
  // error.message can carry internal detail (a query fragment, an id). Both
  // boundaries may reference `error.digest` (an opaque reference id) but must
  // not render `error.message` or `{error}` directly into JSX.
  for (const path of CLIENT_BOUNDARY_FILES) {
    const source = read(path);
    assert.doesNotMatch(
      source,
      /\{error\.message\}|\{String\(error\)\}|\{error\}[^.]/,
      `${path} must not render the raw error message`,
    );
  }
});

test("a custom not-found.tsx replaces Next's default 404", () => {
  assert.ok(existsSync("app/not-found.tsx"));
  const source = read("app/not-found.tsx");
  assert.match(source, /export default function NotFound/);
  // RLS makes "does not exist" and "not yours" indistinguishable everywhere
  // else in this app (lib/reports/queries.ts, lib/incidents/queries.ts) — the
  // 404 page must not contradict that by hinting at which one happened.
  assert.doesNotMatch(source, /belongs to (someone|another) (user|person)/i);
});

const LOADING_ROUTES = [
  "app/dashboard/loading.tsx",
  "app/map/loading.tsx",
  "app/reports/loading.tsx",
  "app/reports/[id]/loading.tsx",
  "app/incidents/[id]/loading.tsx",
];

test("every data-fetching route has a loading.tsx", () => {
  for (const path of LOADING_ROUTES) {
    assert.ok(existsSync(path), `${path} is missing`);
    const source = read(path);
    assert.match(source, /LoadingShell/, `${path} should use the shared LoadingShell`);
  }
});

test("each loading.tsx's max-width matches its page's real <main> so content does not jump width when it mounts", () => {
  const pairs = [
    ["app/dashboard/loading.tsx", "app/dashboard/page.tsx"],
    ["app/map/loading.tsx", "app/map/page.tsx"],
    ["app/reports/loading.tsx", "app/reports/page.tsx"],
    ["app/reports/[id]/loading.tsx", "app/reports/[id]/page.tsx"],
    ["app/incidents/[id]/loading.tsx", "app/incidents/[id]/page.tsx"],
  ];
  const maxWidth = (source) => source.match(/max-w-\w+/)?.[0];

  for (const [loadingPath, pagePath] of pairs) {
    const loadingWidth = maxWidth(read(loadingPath));
    const pageWidth = maxWidth(read(pagePath));
    assert.ok(loadingWidth, `${loadingPath} has no max-w-* class`);
    assert.equal(
      loadingWidth,
      pageWidth,
      `${loadingPath} (${loadingWidth}) does not match ${pagePath} (${pageWidth})`,
    );
  }
});

/* ========================================================================== */
/*  Stale copy removed                                                        */
/* ========================================================================== */

test("the report detail page no longer claims risk scoring and incidents are future work", () => {
  const source = read("app/reports/[id]/page.tsx");
  assert.doesNotMatch(
    source,
    /next build phases/i,
    "risk scoring (Phase 7) and incidents (Phase 8) have been live since before Phase 9 — this copy is stale",
  );
});

test("no route still renders the removed ComingNext placeholder", () => {
  assert.ok(!existsSync("components/coming-next.tsx"), "coming-next.tsx should be deleted — Phase 12 is the last phase");
  for (const dir of ["app", "components"]) {
    walk(dir, (full, source) => {
      assert.doesNotMatch(source, /ComingNext/, `${full} still references the removed ComingNext component`);
    });
  }
});

/* ========================================================================== */
/*  Accessibility — findings from an axe-core pass, locked in as regressions  */
/* ========================================================================== */

test("every top-level page has exactly one <main> landmark (axe: landmark-one-main)", () => {
  // The home page and the auth screens (login/signup) were the two gaps an
  // axe-core scan found — every other route already had <main>. Checked by
  // counting literal "<main" occurrences per file, which is what the scan
  // actually complained about (zero, not "more than one").
  const pages = [
    "app/page.tsx",
    "app/(auth)/layout.tsx",
    "app/dashboard/page.tsx",
    "app/map/page.tsx",
    "app/reports/page.tsx",
    "app/reports/[id]/page.tsx",
    "app/incidents/[id]/page.tsx",
    "app/forbidden/page.tsx",
    "app/not-found.tsx",
  ];
  for (const path of pages) {
    const source = read(path);
    const count = (source.match(/<main[\s>]/g) ?? []).length;
    assert.equal(count, 1, `${path} should render exactly one <main> landmark, found ${count}`);
  }
});

test("the dashboard stat tiles' <dt> is never wrapped in a div alongside a non-dt sibling (axe: definition-list)", () => {
  // A <dl> only permits dt/dd as direct children, optionally grouped by a
  // div that contains ONLY dt-then-dd. An earlier draft of the stat-tile icon
  // wrapped <dt> and the icon <span> together in their own div — a second
  // level of div nesting the spec doesn't allow — which axe-core flagged as
  // both "definition-list" and "dlitem" violations. The icon now lives
  // inside <dt> itself instead.
  const source = read("components/incident/dashboard-stats-panel.tsx");
  assert.doesNotMatch(
    source,
    /<div className="flex items-center justify-between gap-2">\s*\n\s*<dt/,
    "the icon must not sit in a div wrapping <dt> — put it inside <dt> itself",
  );
  assert.match(
    source,
    /<dt className="flex items-center justify-between/,
    "the stat tile's icon should live inside <dt>, not a wrapping div",
  );
});

test("no solid white-text button still uses the low-contrast bg-brand-600 (axe: color-contrast)", () => {
  // Measured by hand: white text on #0891b2 (brand-600) is 3.68:1, below the
  // 4.5:1 WCAG AA threshold for normal text. #0e7490 (brand-700) is 5.36:1 —
  // an existing design token, not a new colour. The progress-bar fill in
  // risk-breakdown.tsx is deliberately excluded: it has no text sitting on
  // top of it, so 1.4.3 does not apply there.
  const offenders = [];
  for (const dir of ["app", "components"]) {
    walk(dir, (full, source) => {
      if (full.endsWith("risk-breakdown.tsx")) return;
      if (/bg-brand-600[^"]*text-white|text-white[^"]*bg-brand-600/.test(source)) {
        offenders.push(full);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test("informational text never uses the low-contrast text-slate-400 on a light background (axe: color-contrast)", () => {
  // Measured by hand: slate-400 (#94a3b8) on white is 2.56:1 — well below
  // 4.5:1. slate-500 (#64748b) is 4.76:1 and passes, and is already the
  // codebase's established muted-text token everywhere else (dt labels,
  // hints). Three exceptions, all deliberately left alone:
  //   - `placeholder:text-slate-400` — browser placeholder text, which
  //     axe-core's color-contrast rule does not evaluate.
  //   - the one stat tile on the home page's dark (bg-slate-950) hero band,
  //     where slate-400-on-near-black comfortably passes and slate-500 would
  //     needlessly dim it further.
  //   - the splash's wordmark caption (components/app-splash.tsx), same
  //     reasoning: it only ever sits on the splash's own bg-slate-950.
  //   - the hero's civic-signal panel (components/home/civic-signal-panel.tsx),
  //     same reasoning again: the panel only ever renders on the dark hero
  //     (bg-white/[0.04] over bg-slate-950), never on a light page.
  const DARK_BG_EXCEPTIONS = new Set([
    "app/page.tsx",
    "components/app-splash.tsx",
    "components/home/civic-signal-panel.tsx",
  ]);
  const offenders = [];
  for (const dir of ["app", "components"]) {
    walk(dir, (full, source) => {
      if (DARK_BG_EXCEPTIONS.has(full)) return;
      for (const line of source.split("\n")) {
        if (/\btext-slate-400\b/.test(line) && !/placeholder:text-slate-400/.test(line)) {
          offenders.push(`${full}: ${line.trim()}`);
        }
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test("RiskBadge's score span does not dim its text with opacity (axe: color-contrast)", () => {
  // Measured by hand: opacity-70 applied on top of the already-passing chip
  // colours dropped every risk level's score number to 2.75–3.39:1, below
  // the 4.5:1 threshold. font-normal gives the same "secondary" visual
  // weight without touching the actual rendered colour.
  const source = read("components/risk-badge.tsx");
  assert.doesNotMatch(source, /opacity-70/, "risk-badge.tsx must not use opacity to de-emphasise the score");
  assert.match(source, /font-normal/, "risk-badge.tsx should use font-weight, not opacity, for the score span");
});

test("the rejected incident status chip does not use the low-contrast text-slate-500 (axe: color-contrast)", () => {
  // Measured by hand: text-slate-500 (#64748b) on bg-slate-100 (#f1f5f9) is
  // 4.34:1 — just under the 4.5:1 AA threshold. text-slate-600 (#475569) on
  // the same background is ~6.92:1. Every other status chip already uses a
  // -700/-800 text tone; rejected was the only one left on -500.
  const constants = read("lib/constants.ts");
  const rejectedBlock = constants.match(/rejected:\s*\{[^}]*\}/s);
  assert.ok(rejectedBlock, "could not find the rejected status entry in INCIDENT_STATUS_META");
  assert.doesNotMatch(rejectedBlock[0], /text-slate-500/, "the rejected chip must not use text-slate-500");
  assert.match(rejectedBlock[0], /text-slate-600/, "the rejected chip should use text-slate-600");
});

test("no element combines bg-slate-100 with text-slate-500 (axe: color-contrast)", () => {
  // Same measured pair as the rejected-chip test above (4.34:1, fails 4.5:1),
  // generalised: this exact combination also turned up on the incident-detail
  // and reports-list "no image" placeholders, caught via
  // scripts/verify-preview.mjs's zz-preview axe scan (a branch prior public-page
  // scans never exercised, since seeded demo reports always carried an image
  // URL). Fixed to text-slate-600 (~6.92:1) in both places; this test guards
  // against the same pairing reappearing anywhere else.
  const offenders = [];
  for (const dir of ["app", "components"]) {
    walk(dir, (full, source) => {
      for (const line of source.split("\n")) {
        if (/\bbg-slate-100\b/.test(line) && /\btext-slate-500\b/.test(line)) {
          offenders.push(`${full}: ${line.trim()}`);
        }
      }
    });
  }
  assert.deepEqual(offenders, []);
});

/* ========================================================================== */
/*  Accessibility: reduced motion                                             */
/* ========================================================================== */

test("globals.css silences animation for prefers-reduced-motion", () => {
  const css = read("app/globals.css");
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("the splash mark's animation is a plain CSS class, so the blanket reduced-motion rule actually silences it", () => {
  // The reduced-motion override in globals.css is a blanket `*` selector — it
  // only works if animations are declared as real CSS (a class carrying an
  // `animation` property), never as inline styles or JS-driven keyframes that
  // would bypass a CSS override.
  const splash = read("components/app-splash.tsx");
  assert.match(splash, /nivara-splash-mark/, "the splash mark must use the CSS-animated class");
  assert.doesNotMatch(splash, /style=\{\{[^}]*animation/, "animation must not be set via inline style");

  const css = read("app/globals.css");
  assert.match(css, /\.nivara-splash-mark\s*\{/, "globals.css must define the splash mark's animation");
});

/* ========================================================================== */
/*  Production readiness: the initial-load splash                            */
/* ========================================================================== */

test("AppSplash is mounted exactly once, in the root layout", () => {
  // Mounted anywhere per-page (rather than once in the root layout) would
  // make it re-run on every client-side navigation, which is exactly the
  // "does not interfere with routing" failure mode the splash must avoid.
  const layout = read("app/layout.tsx");
  assert.match(layout, /<AppSplash\s*\/>/, "app/layout.tsx must render <AppSplash />");

  let mountCount = 0;
  walk("app", (full, source) => {
    if (full === "app/layout.tsx") return;
    if (/<AppSplash\b/.test(source)) mountCount++;
  });
  assert.equal(mountCount, 0, "AppSplash must not be mounted anywhere other than the root layout");
});

test("AppSplash always resolves to hidden — no path leaves it permanently visible", () => {
  const splash = read("components/app-splash.tsx");
  // Must be driven by a bounded timer, not an open-ended condition (e.g.
  // waiting on a data fetch that could hang) — a splash that can get stuck
  // visible would violate "no unnecessary artificial delay".
  assert.match(splash, /setTimeout\(/, "the splash must hide itself via a bounded timer");
  assert.match(splash, /setVisible\(false\)/, "the splash must have a code path that hides it");
  assert.doesNotMatch(splash, /while\s*\(/, "the splash must not gate visibility on a loop/condition");
});

/* ========================================================================== */
/*  No debug leftovers                                                        */
/* ========================================================================== */

test("no console.log/debug or TODO/FIXME markers were left in app/components/lib source", () => {
  const offenders = [];
  for (const dir of ["app", "components", "lib"]) {
    walk(dir, (full, source) => {
      if (/console\.(log|debug)\(/.test(source)) offenders.push(`${full} (console.log/debug)`);
      if (/\b(TODO|FIXME|XXX|HACK)\b/.test(source)) offenders.push(`${full} (TODO/FIXME marker)`);
    });
  }
  assert.deepEqual(offenders, []);
});

test("no leftover temporary/preview/debug routes exist under app/", () => {
  const offenders = [];
  walk("app", (full) => {
    const lower = full.toLowerCase();
    if (/zz-|preview|scratch|\bdebug\b|\btemp\b/.test(lower)) offenders.push(full);
  });
  assert.deepEqual(offenders, []);
});

/* ========================================================================== */
/*  helpers                                                                    */
/* ========================================================================== */

function walk(dir, onFile) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, onFile);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    onFile(full, read(full));
  }
}
