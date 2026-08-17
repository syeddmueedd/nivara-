#!/usr/bin/env node
/**
 * Phase 8 tests — incident aggregation and duplicate detection.
 *
 * The matching rule itself (75 m / 72 h, category compatibility, deterministic
 * candidate selection, the duplicate-incident race, counter derivation) lives in
 * `public.attach_report_to_incident` and is proved by the SQL suite against a
 * scratch PostgreSQL — including eight genuinely concurrent attaches that must
 * produce exactly one incident.
 *
 * What runs here is the orchestration around it: authorisation, idempotent
 * re-processing, re-scoring with the Phase 7 engine, and the failure paths.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "./ts-loader.mjs";

const { processReport } = loadTs("lib/incidents/process-report.ts");
const { computeRiskScore } = loadTs("lib/risk/engine.ts");
const { DUPLICATE_RADIUS_METRES, DUPLICATE_WINDOW_HOURS } = loadTs("lib/constants.ts");

const REPORT_ID = "b0000000-0000-0000-0000-000000000001";
const INCIDENT_ID = "c0000000-0000-0000-0000-000000000001";

const RISK_INPUT = {
  observation: {
    blockageSeverity: "severe",
    waterAccumulationVisible: true,
    evidenceQuality: "high",
    confidence: 0.9,
    recommendedPriority: "critical",
  },
  supportingReportCount: 3,
  priorResolvedIncidents: 0,
  area: { name: "Ward 42", drainageDensityScore: 8, historicalWaterloggingScore: 9 },
};

function makeDeps(overrides = {}) {
  const calls = {
    attached: 0,
    gathered: 0,
    scored: 0,
    persisted: [],
    runIds: [],
  };

  let runCounter = 0;

  const deps = {
    async loadReportForCaller() {
      return { id: REPORT_ID };
    },
    async attach() {
      calls.attached += 1;
      return {
        incidentId: INCIDENT_ID,
        created: true,
        alreadyLinked: false,
        reportCount: 1,
        distanceM: 0,
        minutesApart: 0,
      };
    },
    async loadIncidentContext() {
      return {
        lat: 19.1136,
        lng: 72.8697,
        areaId: "aaaa0000-0000-0000-0000-000000000001",
        primaryReportId: REPORT_ID,
      };
    },
    async gather() {
      calls.gathered += 1;
      return RISK_INPUT;
    },
    score(input) {
      calls.scored += 1;
      return computeRiskScore(input);
    },
    async persist(incidentId, runId, result) {
      calls.persisted.push({ incidentId, runId, result });
      calls.runIds.push(runId);
      return { ok: true, riskLevel: result.riskLevel, runId, factorsWritten: result.factors.length };
    },
    newRunId() {
      runCounter += 1;
      return `run-${runCounter}`;
    },
    ...overrides,
  };

  return { deps, calls };
}

/* ========================================================================== */
/*  Thresholds                                                                */
/* ========================================================================== */

test("the locked matching thresholds are 75 m and 72 h in both layers", () => {
  assert.equal(DUPLICATE_RADIUS_METRES, 75);
  assert.equal(DUPLICATE_WINDOW_HOURS, 72);

  // The SQL function must refuse anything wider, and must default to the same.
  const sql = readFileSync(
    "supabase/migrations/20260816130000_attach_report_to_incident.sql",
    "utf8",
  );
  assert.match(sql, /p_radius_metres numeric default 75/);
  assert.match(sql, /p_window_hours\s+integer default 72/);
  assert.match(sql, /p_radius_metres > 75/, "SQL must reject a wider radius");
  assert.match(sql, /p_window_hours > 72/, "SQL must reject a longer window");
  assert.doesNotMatch(sql, /embedding|vector|pgvector/i, "no vector search");
});

/* ========================================================================== */
/*  Happy paths                                                               */
/* ========================================================================== */

test("a new report creates an incident and scores it", async () => {
  const { deps, calls } = makeDeps();
  const outcome = await processReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "processed");
  assert.equal(outcome.created, true);
  assert.equal(outcome.alreadyLinked, false);
  assert.equal(outcome.reportCount, 1);
  assert.equal(calls.attached, 1);
  assert.equal(calls.persisted.length, 1, "the new incident is scored immediately");
  assert.equal(outcome.risk.level, computeRiskScore(RISK_INPUT).riskLevel);
});

test("a matching report links instead of creating, and re-scores", async () => {
  const { deps, calls } = makeDeps({
    async attach() {
      calls.attached += 1;
      return {
        incidentId: INCIDENT_ID,
        created: false,
        alreadyLinked: false,
        reportCount: 2,
        distanceM: 31.4,
        minutesApart: 120,
      };
    },
  });

  const outcome = await processReport(REPORT_ID, deps);

  assert.equal(outcome.created, false);
  assert.equal(outcome.reportCount, 2);
  assert.equal(outcome.distanceM, 31.4);
  assert.equal(
    calls.persisted.length,
    1,
    "merged evidence must trigger a fresh scoring run",
  );
});

test("the Phase 7 engine is used unchanged — scoring is not reimplemented", async () => {
  const { deps, calls } = makeDeps();
  await processReport(REPORT_ID, deps);

  const expected = computeRiskScore(RISK_INPUT);
  const stored = calls.persisted[0].result;

  assert.deepEqual(stored, expected);
  assert.equal(stored.totalScore, expected.totalScore);
  // The model shouted "critical"; the deterministic engine decides.
  assert.equal(stored.aiRecommendedPriority, "critical");
  assert.equal(stored.riskLevel, expected.riskLevel);
});

test("each processing run gets its own run id, so history is preserved", async () => {
  const { deps, calls } = makeDeps();
  await processReport(REPORT_ID, deps);
  await processReport(REPORT_ID, deps);
  await processReport(REPORT_ID, deps);

  assert.deepEqual(calls.runIds, ["run-1", "run-2", "run-3"]);
  assert.equal(new Set(calls.runIds).size, 3, "run ids must never be reused");
});

test("re-processing an already-linked report is a no-op for the linking", async () => {
  const { deps, calls } = makeDeps({
    async attach() {
      calls.attached += 1;
      return {
        incidentId: INCIDENT_ID,
        created: false,
        alreadyLinked: true,
        reportCount: 2,
        distanceM: null,
        minutesApart: null,
      };
    },
  });

  const first = await processReport(REPORT_ID, deps);
  const second = await processReport(REPORT_ID, deps);

  assert.equal(first.incidentId, second.incidentId);
  assert.equal(second.alreadyLinked, true);
  assert.equal(second.created, false);
  assert.equal(second.reportCount, 2, "report_count does not drift on a retry");
});

/* ========================================================================== */
/*  Authorisation and failure paths                                           */
/* ========================================================================== */

test("an unauthorized or unknown report is never attached", async () => {
  const { deps, calls } = makeDeps({
    async loadReportForCaller() {
      return null; // RLS hides someone else's report exactly like a missing one
    },
  });

  const outcome = await processReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "not_found");
  assert.equal(calls.attached, 0, "no incident relationship may be written");
  assert.equal(calls.persisted.length, 0);
});

test("a failed attach leaves nothing behind and does not score", async () => {
  const { deps, calls } = makeDeps({
    async attach() {
      calls.attached += 1;
      throw new Error("check violation");
    },
  });

  const outcome = await processReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "attach_failed");
  assert.equal(calls.persisted.length, 0);
  assert.doesNotMatch(outcome.message, /check violation/, "no internals leak out");
});

test("a missing incident after attach is reported, not silently scored", async () => {
  const { deps, calls } = makeDeps({
    async loadIncidentContext() {
      return null;
    },
  });

  const outcome = await processReport(REPORT_ID, deps);
  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "incident_missing");
  assert.equal(calls.persisted.length, 0);
});

test("a failed score leaves a complete incident, flagged rather than hidden", async () => {
  const { deps } = makeDeps({
    async persist() {
      return { ok: false, message: "The risk score could not be saved." };
    },
  });

  const outcome = await processReport(REPORT_ID, deps);

  // The attach is atomic, so the incident itself is whole — only the score is
  // missing, and re-processing retries it.
  assert.equal(outcome.kind, "processed");
  assert.equal(outcome.created, true);
  assert.equal(outcome.risk, null);
  assert.match(outcome.scoringError, /risk score/i);
});

test("a throwing gatherer or scorer cannot corrupt the incident", async () => {
  for (const override of [
    { gather: async () => { throw new Error("db down"); } },
    { score: () => { throw new Error("bad input"); } },
    { persist: async () => { throw new Error("connection reset"); } },
  ]) {
    const { deps } = makeDeps(override);
    const outcome = await processReport(REPORT_ID, deps);
    assert.equal(outcome.kind, "processed");
    assert.equal(outcome.incidentId, INCIDENT_ID);
    assert.equal(outcome.risk, null);
    assert.ok(outcome.scoringError);
  }
});

test("no route or library introduces embeddings or a vector store", () => {
  for (const file of [
    "lib/incidents/process-report.ts",
    "lib/incidents/queries.ts",
    "app/api/reports/[id]/incident/route.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /embedding|pgvector|vector_store|cosine/i, file);
  }
});

test("the incident route never hands service-role credentials to a browser", () => {
  const route = readFileSync("app/api/reports/[id]/incident/route.ts", "utf8");
  assert.doesNotMatch(route, /NEXT_PUBLIC_[A-Z_]*(SERVICE|SECRET)/);
  assert.match(route, /createAdminClient/, "privileged work is server-side");
  assert.match(route, /getSessionContext/, "the caller is authenticated first");
});
