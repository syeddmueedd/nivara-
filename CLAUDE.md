# NIVARA — working rules

**NIVARA** — AI-Powered Urban Drainage & Waste Risk Intelligence. Hackathon
project addressing India's urban waste and drainage-blockage problem.

## Data safety (non-negotiable)

This project shares a machine with another person's work. The **only** directory
that may be created or modified is this NIVARA project directory.

- Never run `rm -rf`, `git reset --hard`, `git clean -fd`, `git push --force`,
  `DROP DATABASE`, `TRUNCATE` or `supabase db reset` without the user naming the
  exact NIVARA-only path and approving that exact command.
- Never modify a project merely because it is nearby in the filesystem.
- Verify the target path is inside this directory before any file operation.
- When in doubt, do nothing and ask.

## Working style

The user is a beginner developer. One major task at a time. Explain what a task
achieves before asking for it. Give exact commands and say where to run them.
After each major step, report **what changed / files changed / dependencies
added / commands run / verification / warnings / what to do next**, then stop
and wait for confirmation.

## Locked stack

Next.js (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth,
Storage) · Vision AI · Leaflet + OpenStreetMap · Vercel.

Do **not** introduce without explicit approval: IoT hardware, MQTT, Kafka,
Kubernetes, Redis, microservices, a second backend, real hydrological
simulation, a from-scratch ML model, complex GIS topology.

Do not add dependencies that are not actually required.

## Conventions

- No `src/` directory. Routes in `app/`, shared UI in `components/`, logic in
  `lib/`, schema in `supabase/migrations/`.
- Risk levels, score bands and pipeline copy live in `lib/constants.ts`. Never
  redefine them in a component.
- Colours come from the `@theme` block in `app/globals.css`. No hard-coded hex
  values in components.
- Tailwind cannot see dynamically built class names — store full class strings.

## Secrets

Environment variables only. `.env.local` is never committed. `.env.example`
holds names, never values. Anything without a `NEXT_PUBLIC_` prefix is
server-only — the service-role key must never reach a client component. If a key
is exposed, stop and tell the user so it can be rotated.

## Honesty rules

- Risk scores are a transparent scoring model built for this project, never an
  official municipal prediction.
- Demo records are simulated and must be labelled as simulated in the UI.
- Validate vision-model output against an explicit schema before storing it.

## Risk engine contract

Weights (prototype, documented, never presented as an official standard):
blockage severity 30 · standing water 20 · repeated reports 20 · recurrence 15 ·
area context 15. Bands: 0–30 low, 31–60 medium, 61–80 high, 81–100 critical.

Defined in `lib/constants.ts` and mirrored by `public.risk_level_for_score()`.
Change one, change both in the same commit. Every scoring run writes one row per
factor to `risk_score_factors` with points, weight and a human explanation.

## Database rules

- Schema changes are migrations in `supabase/migrations/`, never dashboard clicks.
- All writes to `ai_observations`, `incidents`, `incident_reports`,
  `risk_score_factors` and `audit_log` go through the server with the service
  role. Those tables have no client write policies on purpose.
- `anon` reaches nothing but the `public_incidents` view (coordinates rounded to
  3 dp, no reporter data).
- Never `supabase db reset` to fix a migration. Diagnose it.

## Build phases (one-pass spec)

0 ✅ workspace · 1 ✅ scaffold · 2 ✅ database + RLS · 3 ✅ env + Supabase client ·
4 ✅ auth + roles · 5 ✅ citizen reporting · 6 ✅ AI image analysis · 7 ✅ risk engine ·
8 ✅ incidents + duplicate detection · 9 ✅ Leaflet/OSM maps · 10 ✅ authority dashboard ·
11 ✅ demo/simulation mode · 12 ✅ polish, testing, security, demo readiness

Phase 12 was the last phase in the locked plan. All 12 phases are complete.

Execute phases in order and continue automatically, but stop for: workspace
isolation problems, anything touching files outside NIVARA, a needed credential,
external dashboard setup, an architectural change to the locked plan, an
unresolvable error, or a destructive operation.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
