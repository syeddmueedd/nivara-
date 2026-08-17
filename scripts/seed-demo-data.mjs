#!/usr/bin/env node
/**
 * NIVARA — Phase 11 demo/simulation data seeder.
 *
 * Populates a set of clearly-labelled simulated wards, reports, AI
 * observations and incidents so the map and authority dashboard "look real"
 * for a demo, without any real citizen ever having submitted anything.
 *
 * Every row this script writes carries `is_simulated = true` (area_context,
 * reports, incidents — the columns Phase 2 already reserved for exactly this
 * purpose) or is unambiguously derived from one of those rows (ai_observations,
 * risk_score_factors, audit_log). The UI already renders an amber "Simulated"
 * badge wherever `is_simulated` is true — this script adds data, it does not
 * add a single line of new UI or new honesty logic.
 *
 * Deterministic by design ("prefer deterministic demo data so the
 * presentation doesn't depend on unstable external services" — master build
 * instructions, DEMO DATA section): every scenario's risk score is computed
 * by feeding a hand-authored `RiskInput` straight into the real, pure
 * `computeRiskScore` from lib/risk/engine.ts — the same engine every real
 * report is scored by, unmodified and un-duplicated — rather than depending
 * on live time-window queries that would make the score different every time
 * this script runs.
 *
 * Every write goes through the same privileged surface the real app uses:
 *   - reports / ai_observations / area_context: direct inserts, exactly like
 *     a service-role route would do (this script IS the privileged actor —
 *     there is no citizen upload to proxy, since there is no real photo).
 *   - incident creation and duplicate linking: the real
 *     `attach_report_to_incident` RPC (Phase 8), unmodified.
 *   - risk scoring persistence: the real `apply_risk_score` RPC (Phase 7),
 *     unmodified.
 *   - status transitions + audit trail: the real `update_incident_status`
 *     RPC (Phase 10), unmodified, called with `p_actor_id = null` — no fake
 *     Supabase auth user is ever created for this. The audit trail renders
 *     such an entry as "Someone", and the resolution/rejection note carries
 *     the actual narrative instead.
 *
 * Two ways to run it:
 *
 *   node scripts/seed-demo-data.mjs               live: connects with the
 *                                                  service-role key from
 *                                                  .env.local and writes for
 *                                                  real. Refuses to run twice
 *                                                  unless --reset is passed.
 *
 *   node scripts/seed-demo-data.mjs --print-sql    offline: computes every
 *                                                  risk score locally (no
 *                                                  network, no .env.local
 *                                                  needed) and prints the
 *                                                  exact equivalent SQL to
 *                                                  stdout — runnable by hand
 *                                                  in the Supabase SQL editor,
 *                                                  or for review before
 *                                                  trusting the live path.
 *
 *   Add --reset to either mode to first delete every is_simulated row this
 *   script owns (and only those rows) before reseeding.
 *
 *   npm run seed:demo
 *   npm run seed:demo -- --reset
 *   npm run seed:demo -- --print-sql
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadTs } from "./ts-loader.mjs";

const { computeRiskScore } = loadTs("lib/risk/engine.ts");

const args = process.argv.slice(2);
const PRINT_SQL = args.includes("--print-sql");
const RESET = args.includes("--reset");

/* ========================================================================== */
/*  1. Wards — public.area_context                                           */
/* ========================================================================== */

const WARDS = [
  {
    key: "andheri",
    name: "Andheri East",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.1136,
    lng: 72.8697,
    drainageDensityScore: 8,
    historicalWaterloggingScore: 9,
    populationDensityBand: "very_high",
    notes: "Low-lying belt near the airport service roads; recurring monsoon waterlogging.",
  },
  {
    key: "kurla",
    name: "Kurla",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.0728,
    lng: 72.8826,
    drainageDensityScore: 7,
    historicalWaterloggingScore: 8,
    populationDensityBand: "very_high",
    notes: "Dense mixed residential/industrial area with ageing stormwater lines.",
  },
  {
    key: "dadar",
    name: "Dadar West",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.0178,
    lng: 72.8478,
    drainageDensityScore: 5,
    historicalWaterloggingScore: 6,
    populationDensityBand: "high",
    notes: "Market and transit hub; frequent construction-debris blockages.",
  },
  {
    key: "bandra",
    name: "Bandra West",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.0596,
    lng: 72.8295,
    drainageDensityScore: 3,
    historicalWaterloggingScore: 4,
    populationDensityBand: "high",
    notes: "Better-maintained drainage network; lower historical waterlogging.",
  },
  {
    key: "chembur",
    name: "Chembur",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.0522,
    lng: 72.9005,
    drainageDensityScore: 6,
    historicalWaterloggingScore: 7,
    populationDensityBand: "medium",
    notes: "Former industrial belt; open drains near market roads.",
  },
  {
    key: "malad",
    name: "Malad West",
    city: "Mumbai",
    state: "Maharashtra",
    lat: 19.1874,
    lng: 72.8484,
    drainageDensityScore: 4,
    historicalWaterloggingScore: 5,
    populationDensityBand: "medium",
    notes: "Suburban rail corridor; subway/underpass flooding in heavy rain.",
  },
];

/* ========================================================================== */
/*  2. Incident scenarios                                                    */
/* ========================================================================== */
/*
 * Each scenario becomes one incident. `reports` is the cluster of citizen
 * submissions merged into it (1 report = no duplicate detection involved, 2+
 * = attach_report_to_incident genuinely matches them by proximity/time, the
 * same as it would for real citizens photographing the same drain).
 *
 * `observation` on a report is the simulated AI analysis result. `null` means
 * "analysis failed" — recorded exactly like lib/ai's own recordFailure path,
 * to demonstrate that the incident/report pipeline tolerates it gracefully.
 *
 * Only the FIRST report with a non-null observation feeds the risk engine
 * (matching gatherRiskInput's real behaviour: one primary observation per
 * incident). `priorResolvedIncidents` is set by hand per scenario rather than
 * computed, and is only ever set to a nonzero value when a genuinely-resolved
 * prior incident exists in this same seed set at essentially the same spot
 * (see andheri-marol-old / andheri-marol-new below) — never fabricated.
 */

const SCENARIOS = [
  {
    key: "andheri-flyover",
    ward: "andheri",
    title: "Blocked stormwater drain near Andheri East flyover",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "resolved",
    resolutionNote:
      "Cleared by the ward sanitation crew; blockage was construction debris washed into the drain during the last spell of rain.",
    reports: [
      {
        reportedDaysAgo: 12,
        addressText: "Service road, Andheri East flyover, near Marol junction",
        description:
          "Drain completely choked with plastic waste and construction rubble. Water not draining after yesterday's rain.",
        observation: {
          wasteTypes: ["mixed", "construction_debris"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.92,
          observations:
            "Heavy accumulation of mixed waste and construction debris fully obstructing the drain opening. Standing water visible along the service road.",
          recommendedAction: "Dispatch a cleaning crew within 24-48 hours.",
          recommendedPriority: "critical",
        },
      },
      {
        reportedDaysAgo: 11.9,
        addressText: "Andheri East flyover service road, opposite bus stop",
        description: "Same drain as before, still blocked. Bad smell too.",
        observation: {
          wasteTypes: ["mixed"],
          severity: "high",
          waterVisible: true,
          evidenceQuality: "medium",
          confidence: 0.74,
          observations: "Confirms significant blockage and standing water at the same location.",
          recommendedAction: "Prioritise for the next cleaning round.",
          recommendedPriority: "high",
        },
      },
      {
        reportedDaysAgo: 11.7,
        addressText: "Andheri East flyover, near Marol junction signal",
        description: "Third report in two days — this drain needs urgent attention.",
        observation: {
          wasteTypes: ["mixed", "construction_debris"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.9,
          observations: "Blockage unchanged from earlier reports; standing water has spread further.",
          recommendedAction: "Urgent dispatch recommended.",
          recommendedPriority: "critical",
        },
      },
      {
        reportedDaysAgo: 11.5,
        addressText: "Andheri East flyover, near Marol junction signal",
        description: "Fourth report — water is now spilling onto the flyover approach itself.",
        observation: {
          wasteTypes: ["mixed", "construction_debris"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.91,
          observations: "Blockage and standing water have worsened; water now reaching the flyover approach.",
          recommendedAction: "Escalate — this is now affecting vehicle safety on the approach.",
          recommendedPriority: "critical",
        },
      },
      {
        reportedDaysAgo: 11.3,
        addressText: "Andheri East flyover service road",
        description: "Fifth report from a different commuter — this really needs urgent action.",
        observation: {
          wasteTypes: ["mixed"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "medium",
          confidence: 0.8,
          observations: "Independent confirmation of the same severe blockage and standing water.",
          recommendedAction: "Treat as top priority for the next dispatch round.",
          recommendedPriority: "critical",
        },
      },
    ],
  },
  {
    key: "andheri-marol-old",
    ward: "andheri",
    title: "Waterlogging near Marol Naka signal",
    offset: { lat: 0.006, lng: -0.004 },
    priorResolvedIncidents: 0,
    targetStatus: "resolved",
    resolutionNote: "Manually desilted after heavy rain. Ward office asked to monitor for recurrence.",
    reports: [
      {
        reportedDaysAgo: 25,
        addressText: "Marol Naka signal, Andheri East",
        description: "Ankle-deep water at the signal every time it rains heavily.",
        observation: {
          wasteTypes: ["silt", "plastic"],
          severity: "high",
          waterVisible: true,
          evidenceQuality: "medium",
          confidence: 0.8,
          observations: "Silt buildup narrowing the drain opening; standing water at the junction.",
          recommendedAction: "Desilt the drain before the next spell of rain.",
          recommendedPriority: "high",
        },
      },
    ],
  },
  {
    key: "andheri-marol-new",
    ward: "andheri",
    title: "Waterlogging again near Marol Naka signal",
    // Deliberately the same spot as andheri-marol-old — attach_report_to_incident
    // excludes resolved incidents from matching, so this correctly becomes a
    // new incident rather than reopening the old one, exactly like production.
    offset: { lat: 0.006, lng: -0.004 },
    priorResolvedIncidents: 1,
    targetStatus: "submitted",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 2,
        addressText: "Marol Naka signal, Andheri East",
        description: "It's back — same spot as a few weeks ago, water pooling again after today's rain.",
        observation: {
          wasteTypes: ["silt", "plastic"],
          severity: "high",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.9,
          observations: "Same location as a previously cleared blockage; silt and plastic accumulating again.",
          recommendedAction: "Re-inspect drainage capacity, not just clear the immediate blockage.",
          recommendedPriority: "high",
        },
      },
    ],
  },
  {
    key: "andheri-seepz",
    ward: "andheri",
    title: "Debris near SEEPZ service road after monsoon",
    offset: { lat: -0.01, lng: 0.012 },
    priorResolvedIncidents: 0,
    targetStatus: "submitted",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 1,
        addressText: "SEEPZ service road, Andheri East",
        description: "Some blockage near the drain, photo came out a bit blurry, it was raining.",
        observation: {
          wasteTypes: ["mixed"],
          severity: "moderate",
          waterVisible: false,
          evidenceQuality: "medium",
          // Below the weak-evidence confidence threshold on purpose — this
          // scenario demonstrates the engine's weak-evidence multiplier via
          // low confidence rather than a low evidence_quality label.
          confidence: 0.32,
          observations: "Partial blockage visible but the image is dark and partially obscured by rain.",
          recommendedAction: "Re-photograph in better conditions if possible; otherwise schedule a routine check.",
          recommendedPriority: "medium",
        },
      },
    ],
  },
  {
    key: "kurla-station",
    ward: "kurla",
    title: "Plastic and silt buildup outside Kurla station east exit",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "under_review",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 5,
        addressText: "Kurla station east exit, near taxi stand",
        description: "Drain outside the station exit is half-blocked with plastic bags and silt.",
        observation: {
          wasteTypes: ["plastic", "silt"],
          severity: "moderate",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.75,
          observations: "Partial blockage from plastic bags and settled silt; no standing water yet.",
          recommendedAction: "Schedule clearing within the week.",
          recommendedPriority: "medium",
        },
      },
      {
        reportedDaysAgo: 4.8,
        addressText: "Kurla station east exit, near taxi stand",
        description: "Confirming the earlier report — still blocked, getting worse.",
        observation: {
          wasteTypes: ["plastic"],
          severity: "moderate",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.68,
          observations: "Same blockage as the earlier report, slightly more waste accumulated.",
          recommendedAction: "Prioritise ahead of the next heavy rain forecast.",
          recommendedPriority: "medium",
        },
      },
    ],
  },
  {
    key: "kurla-lbs",
    ward: "kurla",
    title: "Sewage overflow near LBS Marg junction",
    offset: { lat: -0.008, lng: 0.01 },
    priorResolvedIncidents: 0,
    targetStatus: "assigned",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 3,
        addressText: "LBS Marg junction, near Kurla",
        description: "Sewage is overflowing onto the road at the junction, very bad smell and health risk.",
        observation: {
          wasteTypes: ["sewage"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.95,
          observations: "Sewage visibly overflowing onto the carriageway; standing contaminated water at the junction.",
          recommendedAction: "Treat as a health hazard — dispatch immediately.",
          recommendedPriority: "critical",
        },
      },
    ],
  },
  {
    key: "dadar-tt",
    ward: "dadar",
    title: "Minor litter near Dadar TT circle drain grate",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "submitted",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 1,
        addressText: "Dadar TT circle, near the drain grate",
        description: "A little bit of litter collecting on the grate, nothing serious yet.",
        observation: {
          wasteTypes: ["plastic"],
          severity: "low",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.7,
          observations: "Light litter on the grate; drain is largely clear and functioning.",
          recommendedAction: "Routine collection is sufficient.",
          recommendedPriority: "low",
        },
      },
    ],
  },
  {
    key: "dadar-construction",
    ward: "dadar",
    title: "Construction debris blocking stormwater drain, Dadar West",
    offset: { lat: 0.005, lng: -0.006 },
    priorResolvedIncidents: 0,
    targetStatus: "in_progress",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 4,
        addressText: "Near the market road, Dadar West",
        description: "Construction site next door has been dumping debris into the stormwater drain.",
        observation: {
          wasteTypes: ["construction_debris"],
          severity: "high",
          waterVisible: false,
          evidenceQuality: "high",
          confidence: 0.88,
          observations: "Significant construction debris packed into the drain channel, restricting flow.",
          recommendedAction: "Clear debris and flag the adjacent site for a compliance check.",
          recommendedPriority: "high",
        },
      },
    ],
  },
  {
    key: "bandra-bandstand",
    ward: "bandra",
    title: "Waste accumulation near Bandra Bandstand promenade drain",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "submitted",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 2,
        addressText: "Bandstand promenade, Bandra West",
        description: "Some waste near the drain along the promenade, not blocking much yet.",
        observation: {
          wasteTypes: ["plastic", "other"],
          severity: "low",
          waterVisible: false,
          // Low evidence_quality specifically (rather than low confidence) —
          // demonstrates the engine's weak-evidence multiplier via the other
          // trigger path than andheri-seepz above.
          evidenceQuality: "low",
          confidence: 0.55,
          observations: "Some waste near the drain opening, but the photo angle makes severity hard to judge.",
          recommendedAction: "Routine monitoring.",
          recommendedPriority: "low",
        },
      },
    ],
  },
  {
    key: "bandra-hillroad",
    ward: "bandra",
    title: "Reported blockage near Hill Road market",
    offset: { lat: -0.007, lng: 0.005 },
    priorResolvedIncidents: 0,
    targetStatus: "rejected",
    resolutionNote: "Inspected on-site by the ward engineer; the drain was clear, no blockage found.",
    reports: [
      {
        reportedDaysAgo: 6,
        addressText: "Hill Road market, Bandra West",
        description: "Looked blocked from a distance, could be wrong.",
        observation: {
          wasteTypes: ["organic"],
          severity: "moderate",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.6,
          observations: "Possible partial obstruction near a market stall, image taken from a distance.",
          recommendedAction: "Verify on-site before scheduling a crew.",
          recommendedPriority: "medium",
        },
      },
    ],
  },
  {
    key: "chembur-naka",
    ward: "chembur",
    title: "Blocked culvert near Chembur naka",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "assigned",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 7,
        addressText: "Chembur naka, near the market road culvert",
        description: "Culvert is fully blocked, water backing up onto the road during rain.",
        observation: {
          wasteTypes: ["mixed", "silt"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.9,
          observations: "Culvert opening almost entirely obstructed; water backing up onto the carriageway.",
          recommendedAction: "Dispatch a crew with mechanical desilting equipment.",
          recommendedPriority: "critical",
        },
      },
      {
        reportedDaysAgo: 6.8,
        addressText: "Chembur naka market road",
        description: "Photo did not come out well, but confirming this is still blocked.",
        // null observation: this report's AI analysis failed — the incident
        // pipeline must still merge it in cleanly (Phase 8's real behaviour:
        // a report with no usable analysis is still linked).
        observation: null,
      },
      {
        reportedDaysAgo: 6.5,
        addressText: "Chembur naka, opposite the bus depot",
        description: "Third report for this culvert — please send someone.",
        observation: {
          wasteTypes: ["mixed"],
          severity: "high",
          waterVisible: true,
          evidenceQuality: "medium",
          confidence: 0.7,
          observations: "Consistent with earlier reports — culvert blocked, standing water present.",
          recommendedAction: "Treat as high priority.",
          recommendedPriority: "high",
        },
      },
    ],
  },
  {
    key: "chembur-market",
    ward: "chembur",
    title: "Garbage dump growing near Chembur market road",
    offset: { lat: 0.006, lng: -0.005 },
    priorResolvedIncidents: 0,
    targetStatus: "resolved",
    resolutionNote: "Cleared by the BMC sanitation team within 24 hours of the report.",
    reports: [
      {
        reportedDaysAgo: 3,
        addressText: "Market road, Chembur",
        description: "Garbage piling up next to the drain, starting to spill into it.",
        observation: {
          wasteTypes: ["organic", "plastic"],
          severity: "moderate",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.72,
          observations: "Uncollected garbage adjacent to the drain opening, beginning to encroach on it.",
          recommendedAction: "Schedule collection before it reaches the drain.",
          recommendedPriority: "medium",
        },
      },
    ],
  },
  {
    key: "malad-subway",
    ward: "malad",
    title: "Heavy blockage flooding Malad subway entrance",
    offset: { lat: 0, lng: 0 },
    priorResolvedIncidents: 0,
    targetStatus: "submitted",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 0.2,
        addressText: "Malad subway entrance, near the railway station",
        description: "Subway entrance is flooding badly, drain nearby looks completely choked.",
        observation: {
          wasteTypes: ["silt", "plastic", "sewage"],
          severity: "severe",
          waterVisible: true,
          evidenceQuality: "high",
          confidence: 0.95,
          observations: "Drain fully choked with mixed waste; subway entrance flooding as a direct result.",
          recommendedAction: "Emergency response — pedestrian safety risk.",
          recommendedPriority: "critical",
        },
      },
    ],
  },
  {
    key: "malad-station",
    ward: "malad",
    title: "Overflowing bin area near Malad station west",
    offset: { lat: 0.009, lng: -0.007 },
    priorResolvedIncidents: 0,
    targetStatus: "under_review",
    resolutionNote: null,
    reports: [
      {
        reportedDaysAgo: 8,
        addressText: "Malad station west exit",
        description: "Bins overflowing near the drain, starting to smell.",
        observation: {
          wasteTypes: ["organic", "plastic"],
          severity: "low",
          waterVisible: false,
          evidenceQuality: "medium",
          confidence: 0.65,
          observations: "Overflowing waste bins adjacent to a drain opening; drain itself not yet obstructed.",
          recommendedAction: "Routine collection, monitor the drain.",
          recommendedPriority: "low",
        },
      },
    ],
  },
];

/* ========================================================================== */
/*  3. Risk scoring — the real, pure engine, fed a hand-authored RiskInput    */
/* ========================================================================== */

function primaryObservation(scenario) {
  const primary = scenario.reports.find((report) => report.observation);
  return primary ? primary.observation : null;
}

function scoreScenario(scenario, ward) {
  const observation = primaryObservation(scenario);

  const riskInput = {
    observation: observation
      ? {
          blockageSeverity: observation.severity,
          waterAccumulationVisible: observation.waterVisible,
          evidenceQuality: observation.evidenceQuality,
          confidence: observation.confidence,
          recommendedPriority: observation.recommendedPriority,
        }
      : null,
    supportingReportCount: scenario.reports.length,
    priorResolvedIncidents: scenario.priorResolvedIncidents,
    area: {
      name: ward.name,
      drainageDensityScore: ward.drainageDensityScore,
      historicalWaterloggingScore: ward.historicalWaterloggingScore,
    },
  };

  return computeRiskScore(riskInput);
}

function toFactorPayload(result) {
  return result.factors.map((factor) => ({
    factor_key: factor.key,
    factor_label: factor.label,
    raw_value: factor.rawValue,
    weight: factor.weight,
    points: factor.points,
    explanation: factor.explanation,
  }));
}

/* ========================================================================== */
/*  4. SQL literal helpers (used by --print-sql, and shared by the live path */
/*     for consistent value formatting)                                     */
/* ========================================================================== */

function sqlStr(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlBool(value) {
  if (value === null || value === undefined) return "NULL";
  return value ? "true" : "false";
}

function sqlNum(value) {
  if (value === null || value === undefined) return "NULL";
  return String(value);
}

function sqlEnumArray(values, enumType) {
  if (!values || values.length === 0) return `'{}'::public.${enumType}[]`;
  return `ARRAY[${values.map((v) => sqlStr(v)).join(", ")}]::public.${enumType}[]`;
}

function sqlTimestamp(date) {
  return `${sqlStr(date.toISOString())}::timestamptz`;
}

function sqlJsonb(value) {
  return `${sqlStr(JSON.stringify(value))}::jsonb`;
}

/* ========================================================================== */
/*  5. Build the full SQL script                                             */
/* ========================================================================== */

function buildSql({ now, reset }) {
  const lines = [];
  const push = (line) => lines.push(line);

  push("-- NIVARA Phase 11 — simulated demo data.");
  push("-- Generated by scripts/seed-demo-data.mjs. Safe to run more than once:");
  push("-- pass --reset to wipe prior simulated rows first, otherwise the script");
  push("-- (live mode) refuses to run twice.");
  push("begin;");
  push("");

  if (reset) {
    push("-- --reset: remove every row this script owns, and only those rows.");
    push(
      "delete from public.audit_log where entity_type = 'incident' and entity_id in (select id from public.incidents where is_simulated = true);",
    );
    push("delete from public.incidents where is_simulated = true;");
    push("delete from public.reports where is_simulated = true;");
    push("delete from public.area_context where is_simulated = true;");
    push("");
  }

  push("-- ---------------------------------------------------------------- wards");
  for (const ward of WARDS) {
    push(
      `insert into public.area_context (name, city, state, centroid_lat, centroid_lng, drainage_density_score, historical_waterlogging_score, population_density_band, notes, is_simulated) ` +
        `values (${sqlStr(ward.name)}, ${sqlStr(ward.city)}, ${sqlStr(ward.state)}, ${sqlNum(ward.lat)}, ${sqlNum(ward.lng)}, ${sqlNum(ward.drainageDensityScore)}, ${sqlNum(ward.historicalWaterloggingScore)}, ${sqlStr(ward.populationDensityBand)}, ${sqlStr(ward.notes)}, true) ` +
        `on conflict (city, name) do update set drainage_density_score = excluded.drainage_density_score, historical_waterlogging_score = excluded.historical_waterlogging_score, population_density_band = excluded.population_density_band, notes = excluded.notes, is_simulated = true;`,
    );
  }
  push("");

  for (const scenario of SCENARIOS) {
    const ward = WARDS.find((w) => w.key === scenario.ward);
    const result = scoreScenario(scenario, ward);
    const factors = toFactorPayload(result);
    const lat = ward.lat + scenario.offset.lat;
    const lng = ward.lng + scenario.offset.lng;

    push(`-- ---- ${scenario.key} — ${scenario.title}`);
    push("do $$");
    push("declare");
    push("  v_area_id uuid;");
    push("  v_incident_id uuid;");
    push("  v_report_id uuid;");
    push("  v_run_id uuid := gen_random_uuid();");
    push("begin");
    push(
      `  select id into v_area_id from public.area_context where city = ${sqlStr(ward.city)} and name = ${sqlStr(ward.name)};`,
    );
    push("");

    scenario.reports.forEach((report, index) => {
      const reportedAt = new Date(now.getTime() - report.reportedDaysAgo * 86_400_000);
      const imagePath = `simulated-demo/${scenario.key}-${index + 1}.jpg`;

      push(`  -- report ${index + 1}/${scenario.reports.length}`);
      push(
        `  insert into public.reports (reporter_id, image_path, description, lat, lng, accuracy_m, address_text, area_id, status, is_simulated, created_at, updated_at) ` +
          `values (null, ${sqlStr(imagePath)}, ${sqlStr(report.description)}, ${sqlNum(lat)}, ${sqlNum(lng)}, 12.0, ${sqlStr(report.addressText)}, v_area_id, ${sqlStr(report.observation ? "analyzed" : "analysis_failed")}, true, ${sqlTimestamp(reportedAt)}, ${sqlTimestamp(reportedAt)}) ` +
          "returning id into v_report_id;",
      );

      if (report.observation) {
        const o = report.observation;
        const rawResponse = {
          analysis: {
            issue_detected: true,
            issue_type: o.wasteTypes,
            drain_visible: true,
            water_accumulation_visible: o.waterVisible,
            severity: o.severity,
            confidence: o.confidence,
            evidence_quality: o.evidenceQuality,
            observations: o.observations,
            recommended_action: o.recommendedAction,
            recommended_priority: o.recommendedPriority,
          },
          nivara: { validation_notes: [], provider: "simulated-demo-data" },
        };
        push(
          `  insert into public.ai_observations (report_id, drain_visible, waste_detected, waste_types, blockage_severity, water_accumulation_visible, evidence_quality, observations, recommended_action, model, model_version, confidence, raw_response, analysis_error, analysed_at) ` +
            `values (v_report_id, true, true, ${sqlEnumArray(o.wasteTypes, "waste_type")}, ${sqlStr(o.severity)}::public.blockage_severity, ${sqlBool(o.waterVisible)}, ${sqlStr(o.evidenceQuality)}::public.evidence_quality, ${sqlStr(o.observations)}, ${sqlStr(o.recommendedAction)}, ${sqlStr("simulated-demo-data")}, ${sqlStr("phase-11-seed")}, ${sqlNum(o.confidence)}, ${sqlJsonb(rawResponse)}, null, ${sqlTimestamp(reportedAt)});`,
        );
      } else {
        push(
          `  insert into public.ai_observations (report_id, analysis_error, analysed_at) ` +
            `values (v_report_id, ${sqlStr("simulated_failure: image too dark to analyse")}, ${sqlTimestamp(reportedAt)});`,
        );
      }

      push(
        "  select attach.incident_id into v_incident_id from public.attach_report_to_incident(v_report_id) as attach;",
      );
      push("");
    });

    push(
      `  perform public.apply_risk_score(v_incident_id, v_run_id, ${sqlNum(result.totalScore)}::smallint, ${sqlJsonb(factors)});`,
    );

    if (scenario.targetStatus !== "submitted") {
      push(
        `  perform public.update_incident_status(v_incident_id, ${sqlStr(scenario.targetStatus)}::public.incident_status, null, 'authority'::public.user_role, ${sqlStr(scenario.resolutionNote)});`,
      );
    }

    push("end $$;");
    push("");
  }

  push("commit;");
  return lines.join("\n");
}

/* ========================================================================== */
/*  6. Live mode — run against the real project via @supabase/supabase-js    */
/* ========================================================================== */

async function runLive({ reset }) {
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) {
    console.error("No .env.local found. Copy .env.example to .env.local and fill it in first.");
    process.exitCode = 1;
    return;
  }

  const env = {};
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }

  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be set in .env.local.",
    );
    process.exitCode = 1;
    return;
  }

  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { count } = await supabase
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("is_simulated", true);

  if (count && count > 0 && !reset) {
    console.error(
      `${count} simulated report(s) already exist. Re-run with --reset to wipe and reseed, or leave as-is.`,
    );
    process.exitCode = 1;
    return;
  }

  if (reset) {
    console.log("Removing existing simulated data...");
    const { data: existingIncidents } = await supabase
      .from("incidents")
      .select("id")
      .eq("is_simulated", true);
    const incidentIds = (existingIncidents ?? []).map((row) => row.id);
    if (incidentIds.length > 0) {
      await supabase
        .from("audit_log")
        .delete()
        .eq("entity_type", "incident")
        .in("entity_id", incidentIds);
    }
    await supabase.from("incidents").delete().eq("is_simulated", true);
    await supabase.from("reports").delete().eq("is_simulated", true);
    await supabase.from("area_context").delete().eq("is_simulated", true);
  }

  console.log("Seeding wards...");
  const wardIdByKey = new Map();
  for (const ward of WARDS) {
    const { data, error } = await supabase
      .from("area_context")
      .upsert(
        {
          name: ward.name,
          city: ward.city,
          state: ward.state,
          centroid_lat: ward.lat,
          centroid_lng: ward.lng,
          drainage_density_score: ward.drainageDensityScore,
          historical_waterlogging_score: ward.historicalWaterloggingScore,
          population_density_band: ward.populationDensityBand,
          notes: ward.notes,
          is_simulated: true,
        },
        { onConflict: "city,name" },
      )
      .select("id")
      .single();
    if (error) throw new Error(`Failed to seed ward ${ward.name}: ${error.message}`);
    wardIdByKey.set(ward.key, data.id);
  }

  const now = new Date();

  console.log(`Seeding ${SCENARIOS.length} incident scenarios...`);
  for (const scenario of SCENARIOS) {
    const ward = WARDS.find((w) => w.key === scenario.ward);
    const areaId = wardIdByKey.get(scenario.ward);
    const lat = ward.lat + scenario.offset.lat;
    const lng = ward.lng + scenario.offset.lng;

    let incidentId = null;

    for (let index = 0; index < scenario.reports.length; index += 1) {
      const report = scenario.reports[index];
      const reportedAt = new Date(now.getTime() - report.reportedDaysAgo * 86_400_000);

      const { data: reportRow, error: reportError } = await supabase
        .from("reports")
        .insert({
          reporter_id: null,
          image_path: `simulated-demo/${scenario.key}-${index + 1}.jpg`,
          description: report.description,
          lat,
          lng,
          accuracy_m: 12,
          address_text: report.addressText,
          area_id: areaId,
          status: report.observation ? "analyzed" : "analysis_failed",
          is_simulated: true,
          created_at: reportedAt.toISOString(),
          updated_at: reportedAt.toISOString(),
        })
        .select("id")
        .single();
      if (reportError) throw new Error(`Failed to insert report for ${scenario.key}: ${reportError.message}`);

      if (report.observation) {
        const o = report.observation;
        const { error: observationError } = await supabase.from("ai_observations").insert({
          report_id: reportRow.id,
          drain_visible: true,
          waste_detected: true,
          waste_types: o.wasteTypes,
          blockage_severity: o.severity,
          water_accumulation_visible: o.waterVisible,
          evidence_quality: o.evidenceQuality,
          observations: o.observations,
          recommended_action: o.recommendedAction,
          model: "simulated-demo-data",
          model_version: "phase-11-seed",
          confidence: o.confidence,
          raw_response: {
            analysis: {
              issue_detected: true,
              issue_type: o.wasteTypes,
              drain_visible: true,
              water_accumulation_visible: o.waterVisible,
              severity: o.severity,
              confidence: o.confidence,
              evidence_quality: o.evidenceQuality,
              observations: o.observations,
              recommended_action: o.recommendedAction,
              recommended_priority: o.recommendedPriority,
            },
            nivara: { validation_notes: [], provider: "simulated-demo-data" },
          },
          analysis_error: null,
          analysed_at: reportedAt.toISOString(),
        });
        if (observationError) {
          throw new Error(`Failed to insert observation for ${scenario.key}: ${observationError.message}`);
        }
      } else {
        const { error: failureError } = await supabase.from("ai_observations").insert({
          report_id: reportRow.id,
          analysis_error: "simulated_failure: image too dark to analyse",
          analysed_at: reportedAt.toISOString(),
        });
        if (failureError) {
          throw new Error(`Failed to insert failure observation for ${scenario.key}: ${failureError.message}`);
        }
      }

      const { data: attached, error: attachError } = await supabase.rpc("attach_report_to_incident", {
        p_report_id: reportRow.id,
      });
      if (attachError) throw new Error(`attach_report_to_incident failed for ${scenario.key}: ${attachError.message}`);
      incidentId = attached[0].incident_id;
    }

    const result = scoreScenario(scenario, ward);
    const { error: scoreError } = await supabase.rpc("apply_risk_score", {
      p_incident_id: incidentId,
      p_run_id: crypto.randomUUID(),
      p_total_score: result.totalScore,
      p_factors: toFactorPayload(result),
    });
    if (scoreError) throw new Error(`apply_risk_score failed for ${scenario.key}: ${scoreError.message}`);

    if (scenario.targetStatus !== "submitted") {
      const { error: statusError } = await supabase.rpc("update_incident_status", {
        p_incident_id: incidentId,
        p_new_status: scenario.targetStatus,
        p_actor_id: null,
        p_actor_role: "authority",
        p_note: scenario.resolutionNote,
      });
      if (statusError) {
        throw new Error(`update_incident_status failed for ${scenario.key}: ${statusError.message}`);
      }
    }

    console.log(`  ${scenario.key}: ${result.riskLevel} (${result.totalScore}) · ${scenario.targetStatus}`);
  }

  console.log(
    `Done. ${WARDS.length} wards, ${SCENARIOS.length} incidents, ` +
      `${SCENARIOS.reduce((total, s) => total + s.reports.length, 0)} reports — all is_simulated = true.`,
  );
}

/* ========================================================================== */
/*  7. Entry point                                                           */
/* ========================================================================== */
/*
 * Guarded so this module can be `import`-ed (by scripts/test-demo-data.mjs,
 * or by anything else that wants WARDS/SCENARIOS/scoreScenario) without
 * connecting to a database, printing SQL, or touching process.exitCode as a
 * side effect of the import itself. Only running the file directly does any
 * of that.
 */
const isMainModule =
  process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

if (isMainModule) {
  if (PRINT_SQL) {
    // Offline: no .env.local, no network. "now" is real — the printed SQL is
    // only stable in shape, not in exact timestamps, matching what a live run
    // would do too (demo data always looks "current" relative to when it runs).
    console.log(buildSql({ now: new Date(), reset: RESET }));
  } else {
    runLive({ reset: RESET }).catch((error) => {
      console.error(error.message ?? error);
      process.exitCode = 1;
    });
  }
}

export { WARDS, SCENARIOS, scoreScenario, toFactorPayload, buildSql };
