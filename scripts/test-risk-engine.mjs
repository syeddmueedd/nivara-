#!/usr/bin/env node
/**
 * Phase 7 tests — the transparent risk engine.
 *
 * The engine is a pure function, so every case here is exact arithmetic rather
 * than an approximation. The database side (atomic persistence, rollback,
 * privileges) is covered by the SQL suite; what runs here is the scoring itself,
 * the payload shape sent to the database, and a cross-check that the TypeScript
 * bands agree with `public.risk_level_for_score()` for all 101 scores.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "./ts-loader.mjs";

const { computeRiskScore } = loadTs("lib/risk/engine.ts");
const { persistRiskScore, toFactorPayload } = loadTs("lib/risk/persist.ts");
const {
  riskLevelFromScore,
  RISK_FACTOR_META,
  RISK_FACTOR_KEYS,
  RISK_MAX_SCORE,
} = loadTs("lib/constants.ts");

/** Nothing detected, no history, no ward: the floor. */
const EMPTY_INPUT = {
  observation: null,
  supportingReportCount: 1,
  priorResolvedIncidents: 0,
  area: null,
};

/** Everything at maximum: the ceiling. */
const MAX_INPUT = {
  observation: {
    blockageSeverity: "severe",
    waterAccumulationVisible: true,
    evidenceQuality: "high",
    confidence: 0.95,
    recommendedPriority: "critical",
  },
  supportingReportCount: 5,
  priorResolvedIncidents: 3,
  area: {
    name: "Ward 42 Andheri East",
    drainageDensityScore: 10,
    historicalWaterloggingScore: 10,
  },
};

const factor = (result, key) => result.factors.find((f) => f.key === key);

/* ========================================================================== */
/*  Weights and totals                                                        */
/* ========================================================================== */

test("weights are the locked values and sum to 100", () => {
  assert.equal(RISK_FACTOR_META.blockage_severity.maxPoints, 30);
  assert.equal(RISK_FACTOR_META.water_accumulation.maxPoints, 20);
  assert.equal(RISK_FACTOR_META.repeated_reports.maxPoints, 20);
  assert.equal(RISK_FACTOR_META.recurrence.maxPoints, 15);
  assert.equal(RISK_FACTOR_META.area_context.maxPoints, 15);
  assert.equal(RISK_MAX_SCORE, 100);
});

test("zero-score case", () => {
  const result = computeRiskScore(EMPTY_INPUT);
  assert.equal(result.totalScore, 0);
  assert.equal(result.riskLevel, "low");
  assert.equal(result.factors.length, 5);
  assert.ok(result.factors.every((f) => f.points === 0));
});

test("maximum-score case reaches exactly 100 and is critical", () => {
  const result = computeRiskScore(MAX_INPUT);
  assert.equal(result.totalScore, 100);
  assert.equal(result.riskLevel, "critical");
  assert.equal(
    result.factors.reduce((sum, f) => sum + f.points, 0),
    100,
    "the stored factor points must add up to the stored total",
  );
});

test("total is the sum of weighted factor points, never more than 100", () => {
  const cases = [EMPTY_INPUT, MAX_INPUT, { ...MAX_INPUT, supportingReportCount: 999 }];
  for (const input of cases) {
    const result = computeRiskScore(input);
    const sum = result.factors.reduce((total, f) => total + f.points, 0);
    assert.equal(result.totalScore, Math.min(100, sum));
    assert.ok(result.totalScore >= 0 && result.totalScore <= 100);
    for (const f of result.factors) {
      assert.ok(f.points <= f.weight, `${f.key} awarded more than its weight`);
      assert.ok(f.normalized >= 0 && f.normalized <= 1);
    }
  }
});

test("absurd inputs are clamped rather than trusted", () => {
  const result = computeRiskScore({
    ...MAX_INPUT,
    supportingReportCount: Number.MAX_SAFE_INTEGER,
    priorResolvedIncidents: -5,
    area: {
      name: "Broken ward",
      drainageDensityScore: 9999,
      historicalWaterloggingScore: Number.NaN,
    },
  });
  assert.ok(result.totalScore <= 100);
  assert.equal(factor(result, "recurrence").points, 0);
  assert.ok(factor(result, "area_context").points <= 15);
});

/* ========================================================================== */
/*  Individual factors                                                        */
/* ========================================================================== */

test("factor: blockage severity ladder", () => {
  const expected = { none: 0, low: 8, moderate: 15, high: 24, severe: 30 };
  for (const [severity, points] of Object.entries(expected)) {
    const result = computeRiskScore({
      ...EMPTY_INPUT,
      observation: {
        blockageSeverity: severity,
        waterAccumulationVisible: false,
        evidenceQuality: "high",
        confidence: 0.9,
        recommendedPriority: null,
      },
    });
    assert.equal(factor(result, "blockage_severity").points, points, severity);
  }
});

test("factor: weak evidence reduces the severity contribution", () => {
  const strong = computeRiskScore({
    ...EMPTY_INPUT,
    observation: {
      blockageSeverity: "severe",
      waterAccumulationVisible: false,
      evidenceQuality: "high",
      confidence: 0.9,
      recommendedPriority: null,
    },
  });
  const blurry = computeRiskScore({
    ...EMPTY_INPUT,
    observation: {
      blockageSeverity: "severe",
      waterAccumulationVisible: false,
      evidenceQuality: "low",
      confidence: 0.9,
      recommendedPriority: null,
    },
  });
  const unsure = computeRiskScore({
    ...EMPTY_INPUT,
    observation: {
      blockageSeverity: "severe",
      waterAccumulationVisible: false,
      evidenceQuality: "high",
      confidence: 0.2,
      recommendedPriority: null,
    },
  });

  assert.equal(factor(strong, "blockage_severity").points, 30);
  assert.equal(factor(blurry, "blockage_severity").points, 21);
  assert.equal(factor(unsure, "blockage_severity").points, 21);
  assert.match(factor(blurry, "blockage_severity").explanation, /hard to read/);
});

test("factor: standing water is all-or-nothing, and unknown scores zero", () => {
  const visible = computeRiskScore({
    ...EMPTY_INPUT,
    observation: {
      blockageSeverity: "none",
      waterAccumulationVisible: true,
      evidenceQuality: "high",
      confidence: 0.9,
      recommendedPriority: null,
    },
  });
  assert.equal(factor(visible, "water_accumulation").points, 20);
  assert.match(factor(visible, "water_accumulation").explanation, /Standing water is visible/);

  const unknown = computeRiskScore(EMPTY_INPUT);
  assert.equal(factor(unknown, "water_accumulation").points, 0);
  assert.match(factor(unknown, "water_accumulation").explanation, /could not be assessed/);
});

test("factor: repeated reports step function", () => {
  const expected = { 0: 0, 1: 0, 2: 8, 3: 14, 4: 18, 5: 20, 12: 20 };
  for (const [count, points] of Object.entries(expected)) {
    const result = computeRiskScore({
      ...EMPTY_INPUT,
      supportingReportCount: Number(count),
    });
    assert.equal(
      factor(result, "repeated_reports").points,
      points,
      `${count} reports`,
    );
  }
  const many = computeRiskScore({ ...EMPTY_INPUT, supportingReportCount: 3 });
  assert.match(factor(many, "repeated_reports").explanation, /3 separate reports/);
});

test("factor: recurrence step function", () => {
  const expected = { 0: 0, 1: 8, 2: 11, 3: 15, 9: 15 };
  for (const [count, points] of Object.entries(expected)) {
    const result = computeRiskScore({
      ...EMPTY_INPUT,
      priorResolvedIncidents: Number(count),
    });
    assert.equal(factor(result, "recurrence").points, points, `${count} prior`);
  }
  const repeat = computeRiskScore({ ...EMPTY_INPUT, priorResolvedIncidents: 2 });
  assert.match(factor(repeat, "recurrence").explanation, /cleared 2 times/);
});

test("factor: area context blends drainage and waterlogging", () => {
  const worst = computeRiskScore({
    ...EMPTY_INPUT,
    area: { name: "W", drainageDensityScore: 10, historicalWaterloggingScore: 10 },
  });
  const middling = computeRiskScore({
    ...EMPTY_INPUT,
    area: { name: "W", drainageDensityScore: 5, historicalWaterloggingScore: 5 },
  });
  const best = computeRiskScore({
    ...EMPTY_INPUT,
    area: { name: "W", drainageDensityScore: 0, historicalWaterloggingScore: 0 },
  });

  assert.equal(factor(worst, "area_context").points, 15);
  assert.equal(factor(middling, "area_context").points, 8);
  assert.equal(factor(best, "area_context").points, 0);
  assert.match(factor(best, "area_context").explanation, /drainage burden of 0\/10/);
});

test("factor: an unmatched ward scores zero and says why", () => {
  const result = computeRiskScore(EMPTY_INPUT);
  assert.equal(factor(result, "area_context").points, 0);
  assert.match(
    factor(result, "area_context").explanation,
    /not been matched to a ward/,
  );
});

/* ========================================================================== */
/*  Missing and partial AI observations                                       */
/* ========================================================================== */

test("missing or partial AI observation degrades gracefully", () => {
  const noAnalysis = computeRiskScore(EMPTY_INPUT);
  assert.match(
    factor(noAnalysis, "blockage_severity").explanation,
    /No image analysis is available/,
  );

  const partial = computeRiskScore({
    ...EMPTY_INPUT,
    observation: {
      blockageSeverity: null,
      waterAccumulationVisible: null,
      evidenceQuality: null,
      confidence: null,
      recommendedPriority: null,
    },
  });
  assert.equal(partial.totalScore, 0);
  assert.equal(partial.factors.length, 5, "all five factors are still recorded");

  // A report with no AI analysis but three sightings still scores.
  const noAiButRepeated = computeRiskScore({
    ...EMPTY_INPUT,
    supportingReportCount: 4,
    priorResolvedIncidents: 1,
  });
  assert.equal(noAiButRepeated.totalScore, 26);
  assert.equal(noAiButRepeated.riskLevel, "low");
});

/* ========================================================================== */
/*  Bands                                                                     */
/* ========================================================================== */

test("risk band boundaries", () => {
  const boundaries = [
    [0, "low"], [30, "low"], [31, "medium"], [60, "medium"],
    [61, "high"], [80, "high"], [81, "critical"], [100, "critical"],
  ];
  for (const [score, level] of boundaries) {
    assert.equal(riskLevelFromScore(score), level, `score ${score}`);
  }
});

test("TypeScript bands agree with public.risk_level_for_score for every score", () => {
  // Fixture exported from the database:
  //   \copy (select s, public.risk_level_for_score(s) from generate_series(0,100) s)
  const rows = readFileSync("scripts/fixtures/sql-risk-bands.csv", "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split(","));

  assert.equal(rows.length, 101);
  for (const [score, level] of rows) {
    assert.equal(
      riskLevelFromScore(Number(score)),
      level,
      `TypeScript and SQL disagree at score ${score}`,
    );
  }
});

test("the engine derives its level from the shared band function", () => {
  for (let reports = 0; reports <= 6; reports += 1) {
    for (const severity of ["none", "low", "moderate", "high", "severe"]) {
      const result = computeRiskScore({
        observation: {
          blockageSeverity: severity,
          waterAccumulationVisible: reports % 2 === 0,
          evidenceQuality: "high",
          confidence: 0.8,
          recommendedPriority: null,
        },
        supportingReportCount: reports,
        priorResolvedIncidents: reports % 4,
        area: { name: "W", drainageDensityScore: reports, historicalWaterloggingScore: 3 },
      });
      assert.equal(result.riskLevel, riskLevelFromScore(result.totalScore));
    }
  }
});

/* ========================================================================== */
/*  Determinism and the AI's advisory value                                   */
/* ========================================================================== */

test("repeated execution is byte-identical", () => {
  const first = computeRiskScore(MAX_INPUT);
  for (let i = 0; i < 25; i += 1) {
    assert.deepEqual(computeRiskScore(MAX_INPUT), first);
  }
});

test("the AI's recommended_priority never changes the score", () => {
  const base = {
    ...EMPTY_INPUT,
    supportingReportCount: 2,
    observation: {
      blockageSeverity: "moderate",
      waterAccumulationVisible: false,
      evidenceQuality: "high",
      confidence: 0.8,
      recommendedPriority: null,
    },
  };

  const scores = ["low", "medium", "high", "critical", null].map((priority) => {
    const result = computeRiskScore({
      ...base,
      observation: { ...base.observation, recommendedPriority: priority },
    });
    return { total: result.totalScore, level: result.riskLevel };
  });

  const first = scores[0];
  for (const entry of scores) {
    assert.deepEqual(entry, first, "priority must not influence the arithmetic");
  }

  // ...but it is carried through so the dashboard can show the disagreement.
  const shouty = computeRiskScore({
    ...base,
    observation: { ...base.observation, recommendedPriority: "critical" },
  });
  assert.equal(shouty.aiRecommendedPriority, "critical");
  assert.equal(shouty.riskLevel, "low");
  assert.equal(shouty.agreesWithAi, false);
  assert.equal(computeRiskScore(base).agreesWithAi, null);
});

/* ========================================================================== */
/*  Explanations and persistence payload                                      */
/* ========================================================================== */

test("every factor carries a dashboard-ready explanation", () => {
  for (const input of [EMPTY_INPUT, MAX_INPUT]) {
    const result = computeRiskScore(input);
    assert.equal(result.factors.length, RISK_FACTOR_KEYS.length);
    assert.deepEqual(
      result.factors.map((f) => f.key),
      [...RISK_FACTOR_KEYS],
      "factor order must be stable for reproducible storage",
    );
    for (const f of result.factors) {
      assert.ok(f.explanation.length > 20, `${f.key} explanation too short`);
      assert.match(f.explanation, /[.!]$/, `${f.key} explanation is not a sentence`);
      assert.ok(f.rawValue.length > 0, `${f.key} has no raw value`);
      assert.ok(f.label.length > 0);
    }
  }
});

test("the persistence payload matches the SQL function's expectations", () => {
  const payload = toFactorPayload(computeRiskScore(MAX_INPUT));
  assert.equal(payload.length, 5);
  for (const row of payload) {
    assert.deepEqual(Object.keys(row).sort(), [
      "explanation",
      "factor_key",
      "factor_label",
      "points",
      "raw_value",
      "weight",
    ]);
    assert.equal(typeof row.points, "number");
    assert.ok(row.points <= row.weight);
  }
});

test("persistRiskScore sends one call and reports what was written", async () => {
  const calls = [];
  const client = {
    rpc(name, args) {
      calls.push({ name, args });
      return Promise.resolve({ data: "critical", error: null });
    },
  };

  const outcome = await persistRiskScore(client, {
    incidentId: "cccc0000-0000-0000-0000-000000000001",
    runId: "99999999-0000-0000-0000-000000000001",
    result: computeRiskScore(MAX_INPUT),
  });

  assert.equal(outcome.ok, true);
  assert.equal(outcome.factorsWritten, 5);
  assert.equal(outcome.riskLevel, "critical");
  assert.equal(calls.length, 1, "one atomic call, not one call per factor");
  assert.equal(calls[0].name, "apply_risk_score");
  assert.equal(calls[0].args.p_total_score, 100);
  assert.equal(calls[0].args.p_factors.length, 5);
});

test("a rejected write reports failure and never claims success", async () => {
  const failing = {
    rpc: () => Promise.resolve({ data: null, error: { message: "check violation" } }),
  };
  const outcome = await persistRiskScore(failing, {
    incidentId: "cccc0000-0000-0000-0000-000000000001",
    runId: "99999999-0000-0000-0000-000000000002",
    result: computeRiskScore(MAX_INPUT),
  });
  assert.equal(outcome.ok, false);
  assert.doesNotMatch(outcome.message, /check violation/, "no database internals leak out");

  const throwing = {
    rpc: () => {
      throw new Error("connection reset");
    },
  };
  const thrown = await persistRiskScore(throwing, {
    incidentId: "cccc0000-0000-0000-0000-000000000001",
    runId: "99999999-0000-0000-0000-000000000003",
    result: computeRiskScore(MAX_INPUT),
  });
  assert.equal(thrown.ok, false);
});

test("a run with no factors is refused before it reaches the database", async () => {
  let called = false;
  const client = {
    rpc: () => {
      called = true;
      return Promise.resolve({ data: null, error: null });
    },
  };
  const outcome = await persistRiskScore(client, {
    incidentId: "cccc0000-0000-0000-0000-000000000001",
    runId: "99999999-0000-0000-0000-000000000004",
    result: { totalScore: 50, riskLevel: "medium", factors: [], aiRecommendedPriority: null, agreesWithAi: null },
  });
  assert.equal(outcome.ok, false);
  assert.equal(called, false);
});
