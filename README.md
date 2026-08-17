# NIVARA

**AI-Powered Urban Drainage & Waste Risk Intelligence**

Garbage accumulates around drainage infrastructure long before anyone reports
it, and when reports do arrive they are fragmented, duplicated and impossible to
prioritise. NIVARA turns a citizen's photo into structured AI observations, a
transparent risk score, and one prioritised incident on an authority's map.

```
Photo/report → AI image analysis → Structured observations → Transparent risk engine
→ Incident creation → Priority assignment → Map → Authority dashboard → Resolution tracking
```

> Hackathon prototype. Risk scores come from a transparent scoring model built
> for this project — they are not official municipal predictions. Demonstration
> records are simulated and labelled as such in the UI.

---

## Running it locally

You need **Node.js** (LTS) and **npm**. Run every command from this `nivara`
folder.

**1. Install dependencies** — first time only, takes a few minutes:

```bash
npm install
```

**2. Start the dev server:**

```bash
npm run dev
```

Open <http://localhost:3000>. Press `Ctrl + C` in the terminal to stop it.

**3. Environment variables** — required. Copy `.env.example` to `.env.local`
and fill in real values (Supabase project URL/keys, the vision-AI API key).
`.env.local` is git-ignored and must never be committed.

## Scripts

| Command         | What it does                                  |
| --------------- | --------------------------------------------- |
| `npm run dev`   | Development server with hot reload             |
| `npm run build` | Production build — catches type errors         |
| `npm start`     | Serve the production build                     |
| `npm run lint`  | ESLint                                         |

## Project layout

```
nivara/
├── app/                 # Routes (Next.js App Router)
│   ├── page.tsx         # Landing page
│   ├── report/          # Citizen report flow      (Step 6)
│   └── dashboard/       # Authority dashboard      (Step 11)
├── components/          # Shared UI
├── lib/                 # Constants, helpers, risk engine, queries
├── supabase/
│   └── migrations/      # Database schema          (Step 3)
├── public/              # Static assets
├── .env.example         # Variable NAMES only — never values
└── CLAUDE.md            # Working rules and build order
```

## Stack

Next.js (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth,
Storage) · Vision AI · Leaflet + OpenStreetMap · Vercel

## The risk engine

A deterministic weighted score out of 100. **Prototype weights defined for this
project — not an official municipal standard.**

| Factor | Max points |
| --- | --- |
| Blockage severity | 30 |
| Standing water | 20 |
| Repeated reports | 20 |
| Recurrence history | 15 |
| Area context | 15 |

Bands: **0–30 Low · 31–60 Medium · 61–80 High · 81–100 Critical**

Every factor's awarded points and explanation are written to
`risk_score_factors`, so any score can be reproduced and explained from stored
data alone. The bands are defined once in `lib/constants.ts` and mirrored by
`public.risk_level_for_score()` in the database.

## Build phases

| | Phase | Status |
| --- | --- | --- |
| 0 | Safe workspace check | ✅ |
| 1 | Project scaffold | ✅ |
| 2 | Supabase database + RLS | ✅ migrations written & verified |
| 3 | Environment + Supabase client | ✅ |
| 4 | Authentication + roles | ✅ |
| 5 | Citizen reporting | ✅ |
| 6 | AI image analysis | ✅ |
| 7 | Transparent risk engine | ✅ |
| 8 | Incidents + duplicate detection | ✅ |
| 9 | Leaflet + OpenStreetMap maps | ✅ |
| 10 | Authority dashboard | ✅ |
| 11 | Demo / simulation mode | ✅ |
| 12 | Polish, testing, security, demo readiness | ✅ |
