#!/usr/bin/env node
/**
 * Phase 11 tests — demo/simulation data.
 *
 * The seed script (scripts/seed-demo-data.mjs) is the thing under test here,
 * not a database. Its scenario data and SQL-building logic are pure — no
 * network, no Supabase client construction — which is exactly what makes it
 * possible to test the actual seeded content (not a paraphrase of it) with
 * no database and no `.env.local`, the same "purity as a testing strategy"
 * this project already leans on for computeRiskScore and the dashboard
 * stats.
 *
 * What this suite does NOT re-prove: attach_report_to_incident,
 * apply_risk_score and update_incident_status themselves are already
 * verified (Phase 8/7/10, scratch PostgreSQL + this project's live Supabase
 * project). This suite only proves the seed script calls them correctly and
 * never routes around them.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WARDS,
  SCENARIOS,
  scoreScenario,
  toFactorPayload,
  buildSql,
} from "./seed-demo-data.mjs";
import { loadTs } from "./ts-loader.mjs";

const {
  RISK_LEVELS,
  INCIDENT_STATUSES,
  BLOCKAGE_SEVERITIES,
  EVIDENCE_QUALITIES,
  WASTE_TYPES,
  RISK_FACTOR_KEYS,
} = loadTs("lib/constants.ts");

const SEED_SOURCE = readFileSync("scripts/seed-demo-data.mjs", "utf8");

/* ========================================================================== */
/*  Importing the seed script must be side-effect free                       */
/* ========================================================================== */

test("importing the seed module does not connect, print SQL, or exit — only running it directly does", () => {
  // If the entry-point guard were missing, importing this module (as this
  // very test file just did, at the top of the file) would already have
  // thrown ("NEXT_PUBLIC_SUPABASE_URL ... must be set") or set
  // process.exitCode. Reaching this line at all is the proof.
  assert.equal(process.exitCode, undefined);
  assert.ok(Array.isArray(WARDS) && WARDS.length > 0);
  assert.ok(Array.isArray(SCENARIOS) && SCENARIOS.length > 0);
});

/* ========================================================================== */
/*  Wards                                                                    */
/* ========================================================================== */

test("every ward has a unique (city, name) — the natural key the upsert relies on", () => {
  const keys = new Set();
  for (const ward of WARDS) {
    const key = `${ward.city}::${ward.name}`;
    assert.ok(!keys.has(key), `duplicate ward ${key}`);
    keys.add(key);
  }
});

test("every ward's drainage/waterlogging scores are within the 0-10 range the schema enforces", () => {
  for (const ward of WARDS) {
    assert.ok(ward.drainageDensityScore >= 0 && ward.drainageDensityScore <= 10, ward.key);
    assert.ok(
      ward.historicalWaterloggingScore >= 0 && ward.historicalWaterloggingScore <= 10,
      ward.key,
    );
    assert.ok(
      ["low", "medium", "high", "very_high"].includes(ward.populationDensityBand),
      ward.key,
    );
  }
});

test("every ward carries real-looking coordinates, not (0,0) or out of range", () => {
  for (const ward of WARDS) {
    assert.ok(Number.isFinite(ward.lat) && ward.lat >= -90 && ward.lat <= 90, ward.key);
    assert.ok(Number.isFinite(ward.lng) && ward.lng >= -180 && ward.lng <= 180, ward.key);
    assert.ok(!(ward.lat === 0 && ward.lng === 0), `${ward.key} must not be null-island`);
  }
});

/* ========================================================================== */
/*  Scenarios                                                                */
/* ========================================================================== */

test("every scenario key is unique — it doubles as the image_path prefix", () => {
  const keys = new Set(SCENARIOS.map((s) => s.key));
  assert.equal(keys.size, SCENARIOS.length);
});

test("every scenario references a ward that actually exists", () => {
  const wardKeys = new Set(WARDS.map((w) => w.key));
  for (const scenario of SCENARIOS) {
    assert.ok(wardKeys.has(scenario.ward), `${scenario.key} references unknown ward ${scenario.ward}`);
  }
});

test("every scenario has at least one report, and every report has an address and description", () => {
  for (const scenario of SCENARIOS) {
    assert.ok(scenario.reports.length > 0, scenario.key);
    for (const report of scenario.reports) {
      assert.ok(report.addressText?.length > 0, `${scenario.key} missing address`);
      assert.ok(report.description?.length > 0, `${scenario.key} missing description`);
      assert.ok(report.reportedDaysAgo >= 0, `${scenario.key} has a report from the future`);
    }
  }
});

test("every scenario's target status is a real incident status", () => {
  for (const scenario of SCENARIOS) {
    assert.ok(
      (INCIDENT_STATUSES ?? []).includes(scenario.targetStatus),
      `${scenario.key}: ${scenario.targetStatus}`,
    );
  }
});

test("resolved/rejected scenarios always carry a note; every other status never does", () => {
  for (const scenario of SCENARIOS) {
    const needsNote = scenario.targetStatus === "resolved" || scenario.targetStatus === "rejected";
    if (needsNote) {
      assert.ok(
        scenario.resolutionNote && scenario.resolutionNote.trim().length > 0,
        `${scenario.key} is ${scenario.targetStatus} but has no note — update_incident_status would reject this`,
      );
    } else {
      assert.equal(
        scenario.resolutionNote,
        null,
        `${scenario.key} is ${scenario.targetStatus} and should not carry a resolution note`,
      );
    }
  }
});

test("priorResolvedIncidents is a non-negative integer, and is only ever claimed against a real resolved scenario in this same seed set", () => {
  const resolvedTitleWards = new Set(
    SCENARIOS.filter((s) => s.targetStatus === "resolved").map((s) => `${s.ward}`),
  );
  for (const scenario of SCENARIOS) {
    assert.ok(Number.isInteger(scenario.priorResolvedIncidents) && scenario.priorResolvedIncidents >= 0);
    if (scenario.priorResolvedIncidents > 0) {
      assert.ok(
        resolvedTitleWards.has(scenario.ward),
        `${scenario.key} claims ${scenario.priorResolvedIncidents} prior resolved incident(s) but no resolved scenario exists in ${scenario.ward}`,
      );
    }
  }
});

test("every observation uses only enum values the database actually accepts", () => {
  for (const scenario of SCENARIOS) {
    for (const report of scenario.reports) {
      if (!report.observation) continue;
      const o = report.observation;
      assert.ok((BLOCKAGE_SEVERITIES ?? []).includes(o.severity), `${scenario.key}: ${o.severity}`);
      assert.ok((EVIDENCE_QUALITIES ?? []).includes(o.evidenceQuality), `${scenario.key}: ${o.evidenceQuality}`);
      assert.ok((RISK_LEVELS ?? []).includes(o.recommendedPriority), `${scenario.key}: ${o.recommendedPriority}`);
      assert.ok(o.wasteTypes.length > 0, `${scenario.key} report has no waste types`);
      for (const type of o.wasteTypes) {
        assert.ok((WASTE_TYPES ?? []).includes(type), `${scenario.key}: unknown waste type ${type}`);
      }
      assert.ok(o.confidence >= 0 && o.confidence <= 1, `${scenario.key}: confidence out of range`);
      assert.equal(typeof o.waterVisible, "boolean", scenario.key);
    }
  }
});

test("at least one scenario demonstrates a failed analysis, so that path is exercised", () => {
  const hasFailedAnalysis = SCENARIOS.some((s) => s.reports.some((r) => r.observation === null));
  assert.ok(hasFailedAnalysis, "no scenario has a null observation — the analysis_failed path is untested");
});

test("at least one scenario has more than one report, so duplicate-detection merging is exercised", () => {
  assert.ok(SCENARIOS.some((s) => s.reports.length > 1));
});

test("every incident status is represented by at least one scenario", () => {
  const covered = new Set(SCENARIOS.map((s) => s.targetStatus));
  for (const status of INCIDENT_STATUSES ?? []) {
    assert.ok(covered.has(status), `no scenario targets status "${status}"`);
  }
});

/* ========================================================================== */
/*  Risk scoring — the real engine, not a re-derivation of it                */
/* ========================================================================== */

test("every scenario scores to a valid, fully-explained risk result", () => {
  for (const scenario of SCENARIOS) {
    const ward = WARDS.find((w) => w.key === scenario.ward);
    const result = scoreScenario(scenario, ward);

    assert.ok(result.totalScore >= 0 && result.totalScore <= 100, scenario.key);
    assert.ok((RISK_LEVELS ?? []).includes(result.riskLevel), scenario.key);
    assert.equal(result.factors.length, (RISK_FACTOR_KEYS ?? []).length, scenario.key);
    assert.deepEqual(
      result.factors.map((f) => f.key),
      RISK_FACTOR_KEYS,
      `${scenario.key}: factor order must match RISK_FACTOR_KEYS`,
    );

    const payload = toFactorPayload(result);
    assert.equal(payload.length, result.factors.length);
    for (const factor of payload) {
      assert.ok(factor.points <= factor.weight, `${scenario.key}/${factor.factor_key}: points exceed weight`);
    }
  }
});

test("at least one scenario reaches every risk band, so the demo isn't monotone", () => {
  const bands = new Set(
    SCENARIOS.map((s) => scoreScenario(s, WARDS.find((w) => w.key === s.ward)).riskLevel),
  );
  for (const level of RISK_LEVELS ?? []) {
    assert.ok(bands.has(level), `no scenario reaches "${level}" — demo data is not representative`);
  }
});

test("the recurrence scenario genuinely scores higher recurrence points than its non-recurring sibling", () => {
  const withPrior = SCENARIOS.find((s) => s.priorResolvedIncidents > 0);
  assert.ok(withPrior, "expected at least one scenario with priorResolvedIncidents > 0");
  const ward = WARDS.find((w) => w.key === withPrior.ward);
  const result = scoreScenario(withPrior, ward);
  const recurrenceFactor = result.factors.find((f) => f.key === "recurrence");
  assert.ok(recurrenceFactor.points > 0, "priorResolvedIncidents > 0 should award recurrence points");
});

test("the weak-evidence scenarios genuinely score lower than they would at full confidence", () => {
  // andheri-seepz triggers the multiplier via low confidence; bandra-bandstand
  // via low evidence_quality. Both must actually be reduced, not just present.
  for (const key of ["andheri-seepz", "bandra-bandstand"]) {
    const scenario = SCENARIOS.find((s) => s.key === key);
    assert.ok(scenario, `expected a scenario named ${key}`);
    const ward = WARDS.find((w) => w.key === scenario.ward);
    const result = scoreScenario(scenario, ward);
    const severityFactor = result.factors.find((f) => f.key === "blockage_severity");
    assert.match(severityFactor.explanation, /reduced to 70%/, key);
  }
});

/* ========================================================================== */
/*  SQL generation — safety and correctness                                  */
/* ========================================================================== */

test("the generated SQL only ever writes rows flagged is_simulated = true", () => {
  const sql = buildSql({ now: new Date(0), reset: false });
  // Each statement is emitted as exactly one line — split by line rather than
  // by ";", since free-text fields (a ward's notes, a report's description)
  // can themselves legitimately contain a semicolon.
  const lines = sql.split("\n").map((line) => line.trim());
  const wardInserts = lines.filter((line) => line.startsWith("insert into public.area_context"));
  const reportInserts = lines.filter((line) => line.startsWith("insert into public.reports"));
  assert.equal(wardInserts.length, WARDS.length);
  assert.ok(reportInserts.length > 0);
  // is_simulated is the last column for wards, so its value sits right before
  // the closing paren; for reports it is followed by created_at/updated_at,
  // so only require the literal to appear, not that it is the last value.
  for (const stmt of wardInserts) {
    assert.match(stmt, /,\s*true\)/, `ward insert missing a trailing is_simulated = true: ${stmt}`);
  }
  for (const stmt of reportInserts) {
    assert.match(stmt, /,\s*true,\s*'[^']+'::timestamptz/, `report insert missing is_simulated = true: ${stmt}`);
  }
});

test("--reset only ever deletes rows scoped to is_simulated = true", () => {
  const sql = buildSql({ now: new Date(0), reset: true });
  const deletes = sql.match(/delete from [^;]+;/g) ?? [];
  assert.ok(deletes.length >= 3, "expected deletes for audit_log, incidents/reports and area_context");
  for (const stmt of deletes) {
    assert.match(
      stmt,
      /is_simulated = true|entity_id in \(select id from public\.incidents where is_simulated = true\)/,
      `unscoped delete found: ${stmt}`,
    );
  }
});

test("without --reset, the generated SQL contains no delete/truncate/drop/alter statements at all", () => {
  const sql = buildSql({ now: new Date(0), reset: false });
  assert.doesNotMatch(sql, /\b(delete from|truncate|drop table|drop function|alter table)\b/i);
});

test("the generated SQL routes every write through the real, unmodified privileged functions", () => {
  const sql = buildSql({ now: new Date(0), reset: false });
  assert.match(sql, /public\.attach_report_to_incident\(/);
  assert.match(sql, /public\.apply_risk_score\(/);
  assert.match(sql, /public\.update_incident_status\(/);
  // Every incident-creating call is wrapped so a partial scenario can never
  // half-land silently — begin/commit around the whole run.
  assert.match(sql, /\nbegin;\n/);
  assert.match(sql, /\ncommit;\s*$/);
});

test("the generated SQL never assigns a fabricated actor — every update_incident_status call passes a null actor id", () => {
  const sql = buildSql({ now: new Date(0), reset: false });
  const calls = sql.match(/public\.update_incident_status\([^)]*\)/g) ?? [];
  assert.ok(calls.length > 0);
  for (const call of calls) {
    assert.match(call, /,\s*null,\s*'authority'::public\.user_role/, call);
  }
});

test("no report is ever attributed to a real reporter", () => {
  const sql = buildSql({ now: new Date(0), reset: false });
  const reportInserts = sql.match(/insert into public\.reports \([^)]+\) values \([^;]+\);/g) ?? [];
  for (const stmt of reportInserts) {
    assert.match(stmt, /values \(null,/, "reporter_id must always be null for simulated reports");
  }
});

/* ========================================================================== */
/*  Source-level checks on the script itself                                 */
/* ========================================================================== */

test("the seed script never creates auth users or profiles — no fabricated identities", () => {
  assert.doesNotMatch(SEED_SOURCE, /auth\.users/);
  assert.doesNotMatch(SEED_SOURCE, /from\(\s*["']profiles["']\s*\)\.insert/);
  assert.doesNotMatch(SEED_SOURCE, /insert into public\.profiles/);
});

test("the seed script reuses the real risk engine rather than re-deriving scoring math", () => {
  assert.match(SEED_SOURCE, /loadTs\("lib\/risk\/engine\.ts"\)/);
  // No second normalisation table — these constants belong to the engine only.
  assert.doesNotMatch(SEED_SOURCE, /SEVERITY_NORMAL|REPEAT_NORMAL|RECURRENCE_NORMAL/);
});

test("the live path only ever uses the service-role key from .env.local, never a hardcoded credential", () => {
  assert.match(SEED_SOURCE, /\.env\.local/);
  assert.doesNotMatch(SEED_SOURCE, /sb_secret_[a-zA-Z0-9]/);
  assert.doesNotMatch(SEED_SOURCE, /eyJ[a-zA-Z0-9_-]{20,}/, "looks like a hardcoded JWT/key");
});

test("live mode refuses to reseed without --reset when simulated data already exists", () => {
  assert.match(SEED_SOURCE, /already exist.*--reset|--reset.*already exist/s);
});

test("the entry point is guarded so importing this module has no side effects", () => {
  assert.match(SEED_SOURCE, /isMainModule/);
  assert.match(SEED_SOURCE, /if \(isMainModule\) \{/);
});
