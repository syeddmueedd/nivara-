#!/usr/bin/env node
/**
 * Phase 6 tests — AI image analysis.
 *
 * The sandbox this was written in cannot reach Anthropic or Supabase, and the
 * production app should not need to either in order to be tested. Every
 * external interaction is injected into `analyzeReport`, so the failure paths
 * that are hardest to reach through a browser are the easiest to assert here.
 *
 *   npm test
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadTs } from "./ts-loader.mjs";

const { validateVisionAnalysis, extractJsonObject } = loadTs("lib/ai/schema.ts");
const { analyzeReport } = loadTs("lib/ai/analyze-report.ts");
const { VisionProviderError } = loadTs("lib/ai/provider.ts");
const { anthropicVisionProvider } = loadTs("lib/ai/anthropic.ts");

const REPORT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

const VALID_ANALYSIS = {
  issue_detected: true,
  issue_type: ["plastic", "mixed"],
  drain_visible: true,
  water_accumulation_visible: true,
  severity: "high",
  confidence: 0.87,
  evidence_quality: "high",
  observations: "The gully is covered by plastic bags and water is pooling across the footpath.",
  recommended_action: "Dispatch a clearing crew to remove the plastic and clear the gully.",
  recommended_priority: "high",
};

/* ========================================================================== */
/*  Schema validation                                                         */
/* ========================================================================== */

test("valid AI response passes validation", () => {
  const result = validateVisionAnalysis(VALID_ANALYSIS);
  assert.equal(result.ok, true);
  assert.equal(result.value.severity, "high");
  assert.equal(result.value.confidence, 0.87);
  assert.deepEqual(result.value.issue_type, ["plastic", "mixed"]);
  assert.deepEqual(result.notes, []);
});

test("JSON wrapped in prose or fences is still extracted", () => {
  const fenced = "Here you go:\n```json\n" + JSON.stringify(VALID_ANALYSIS) + "\n```\nHope that helps.";
  assert.equal(validateVisionAnalysis(fenced).ok, true);

  const prose = "Sure! " + JSON.stringify(VALID_ANALYSIS) + " Let me know if you need more.";
  assert.equal(validateVisionAnalysis(prose).ok, true);

  assert.equal(extractJsonObject("no json at all"), null);
  assert.equal(extractJsonObject(42), null);
});

test("malformed AI response is rejected", () => {
  for (const bad of ["", "I could not analyse this image.", "[]", null, 7, "{ broken"]) {
    const result = validateVisionAnalysis(bad);
    assert.equal(result.ok, false, `should reject: ${JSON.stringify(bad)}`);
    assert.ok(result.issues.length > 0);
  }
});

test("invalid enum values are rejected", () => {
  const severity = validateVisionAnalysis({ ...VALID_ANALYSIS, severity: "catastrophic" });
  assert.equal(severity.ok, false);
  assert.match(severity.issues.join(" "), /severity/);

  const quality = validateVisionAnalysis({ ...VALID_ANALYSIS, evidence_quality: "excellent" });
  assert.equal(quality.ok, false);

  const priority = validateVisionAnalysis({ ...VALID_ANALYSIS, recommended_priority: "urgent" });
  assert.equal(priority.ok, false);
});

test("confidence outside 0-1 is rejected, never clamped", () => {
  for (const confidence of [1.5, -0.1, 100, Number.NaN, Infinity, "0.5"]) {
    const result = validateVisionAnalysis({ ...VALID_ANALYSIS, confidence });
    assert.equal(result.ok, false, `should reject confidence ${confidence}`);
  }
  assert.equal(validateVisionAnalysis({ ...VALID_ANALYSIS, confidence: 0 }).ok, true);
  assert.equal(validateVisionAnalysis({ ...VALID_ANALYSIS, confidence: 1 }).ok, true);
});

test("missing required fields are rejected", () => {
  for (const key of Object.keys(VALID_ANALYSIS)) {
    const incomplete = { ...VALID_ANALYSIS };
    delete incomplete[key];
    assert.equal(
      validateVisionAnalysis(incomplete).ok,
      false,
      `should reject a response missing ${key}`,
    );
  }
});

test("unrecognised issue_type members are dropped, not trusted", () => {
  const result = validateVisionAnalysis({
    ...VALID_ANALYSIS,
    issue_type: ["plastic", "toxic_waste", "plastic", 42],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.issue_type, ["plastic"]);
  assert.match(result.notes.join(" "), /Ignored unrecognised/);
});

test("issue_detected=false clamps severity and priority downward", () => {
  const result = validateVisionAnalysis({
    ...VALID_ANALYSIS,
    issue_detected: false,
    severity: "severe",
    recommended_priority: "critical",
    issue_type: ["plastic"],
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.severity, "none");
  assert.equal(result.value.recommended_priority, "low");
  assert.deepEqual(result.value.issue_type, []);
  assert.equal(result.notes.length, 3);
});

test("over-long observations are truncated with a note", () => {
  const result = validateVisionAnalysis({
    ...VALID_ANALYSIS,
    observations: "x".repeat(2000),
  });
  assert.equal(result.ok, true);
  assert.ok(result.value.observations.length <= 600);
  assert.match(result.notes.join(" "), /truncated/);
});

/* ========================================================================== */
/*  Orchestration — every external call is a fake                             */
/* ========================================================================== */

function makeDeps(overrides = {}) {
  const calls = {
    claimed: 0,
    saved: 0,
    failures: [],
    markedAnalyzed: 0,
    // Nothing in the pipeline may remove evidence; these must stay false.
    reportDeleted: false,
    imageDeleted: false,
  };

  const deps = {
    async loadReportForCaller() {
      return { id: REPORT_ID, status: "submitted" };
    },
    async claimForAnalysis() {
      calls.claimed += 1;
      return {
        id: REPORT_ID,
        imagePath: `owner/${REPORT_ID}.jpg`,
        description: "Drain blocked",
        addressText: "Near the bus stop",
      };
    },
    async fetchImage() {
      return { base64: "AAAA", mediaType: "image/jpeg" };
    },
    provider: {
      id: "fake",
      isConfigured: () => true,
      async analyse() {
        return { raw: VALID_ANALYSIS, model: "fake-vision-1", modelVersion: "msg_1" };
      },
    },
    async saveObservation() {
      calls.saved += 1;
    },
    async recordFailure(_id, code, message) {
      calls.failures.push({ code, message });
    },
    async markAnalyzed() {
      calls.markedAnalyzed += 1;
    },
    ...overrides,
  };

  return { deps, calls };
}

test("successful status transition: submitted -> analyzing -> analyzed", async () => {
  const { deps, calls } = makeDeps();
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "analyzed");
  assert.equal(calls.claimed, 1, "claim performs the submitted -> analyzing move");
  assert.equal(calls.saved, 1);
  assert.equal(calls.markedAnalyzed, 1, "analyzing -> analyzed");
  assert.equal(calls.failures.length, 0);
  assert.equal(outcome.model, "fake-vision-1");
});

test("unauthorized or unknown report is not found, and is never claimed", async () => {
  const { deps, calls } = makeDeps({
    async loadReportForCaller() {
      return null; // RLS hides someone else's report exactly like a missing one
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "not_found");
  assert.equal(calls.claimed, 0, "an unauthorized caller must not mutate status");
  assert.equal(calls.saved, 0);
});

test("missing API key returns a configuration error without stranding the report", async () => {
  const { deps, calls } = makeDeps({
    provider: {
      id: "fake",
      isConfigured: () => false,
      async analyse() {
        throw new Error("must not be called");
      },
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "not_configured");
  assert.equal(calls.claimed, 0, "never move to analyzing on a server that cannot analyse");
  assert.equal(calls.failures.length, 0);
  assert.doesNotMatch(outcome.message, /key|ANTHROPIC/i, "no credential hint in the message");
});

test("duplicate processing is refused by the compare-and-set claim", async () => {
  const { deps, calls } = makeDeps({
    async loadReportForCaller() {
      return { id: REPORT_ID, status: "analyzing" };
    },
    async claimForAnalysis() {
      calls.claimed += 1;
      return null; // another run already holds it
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "conflict");
  assert.equal(outcome.currentStatus, "analyzing");
  assert.equal(calls.saved, 0);
  assert.equal(calls.markedAnalyzed, 0);
});

test("missing image fails the analysis and preserves the report", async () => {
  const { deps, calls } = makeDeps({
    async fetchImage() {
      return null;
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "missing_image");
  assert.equal(calls.failures[0].code, "missing_image");
  assert.equal(calls.markedAnalyzed, 0, "failed analysis must not mark analyzed");
  assert.equal(calls.reportDeleted, false);
  assert.equal(calls.imageDeleted, false);
});

test("storage error is recorded as a failure, not a crash", async () => {
  const { deps, calls } = makeDeps({
    async fetchImage() {
      throw new Error("network down");
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);
  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "storage_error");
  assert.equal(calls.failures.length, 1);
});

test("provider timeout and provider error map to failed status", async () => {
  for (const code of ["timeout", "rate_limited", "provider_error"]) {
    const { deps, calls } = makeDeps({
      provider: {
        id: "fake",
        isConfigured: () => true,
        async analyse() {
          throw new VisionProviderError(code, `provider said ${code}`);
        },
      },
    });
    const outcome = await analyzeReport(REPORT_ID, deps);
    assert.equal(outcome.kind, "failed");
    assert.equal(outcome.code, code);
    assert.equal(calls.failures[0].code, code);
    assert.equal(calls.markedAnalyzed, 0);
  }
});

test("an unexpected provider throw is still contained", async () => {
  const { deps } = makeDeps({
    provider: {
      id: "fake",
      isConfigured: () => true,
      async analyse() {
        throw new TypeError("undefined is not a function");
      },
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);
  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "provider_error");
});

test("malformed model output never reaches the database", async () => {
  const { deps, calls } = makeDeps({
    provider: {
      id: "fake",
      isConfigured: () => true,
      async analyse() {
        return { raw: "I think the drain looks bad!", model: "fake", modelVersion: null };
      },
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "invalid_response");
  assert.equal(calls.saved, 0, "nothing is written when validation fails");
  assert.equal(calls.markedAnalyzed, 0);
});

test("out-of-range confidence from the provider fails the run", async () => {
  const { deps, calls } = makeDeps({
    provider: {
      id: "fake",
      isConfigured: () => true,
      async analyse() {
        return {
          raw: { ...VALID_ANALYSIS, confidence: 4.2 },
          model: "fake",
          modelVersion: null,
        };
      },
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);
  assert.equal(outcome.code, "invalid_response");
  assert.equal(calls.saved, 0);
});

test("database failure while saving is reported as failed", async () => {
  const { deps, calls } = makeDeps({
    async saveObservation() {
      throw new Error("insert failed");
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);

  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "database_error");
  assert.equal(calls.failures[0].code, "database_error");
  assert.equal(calls.reportDeleted, false);
});

test("failure to claim due to a database error does not crash", async () => {
  const { deps } = makeDeps({
    async claimForAnalysis() {
      throw new Error("connection lost");
    },
  });
  const outcome = await analyzeReport(REPORT_ID, deps);
  assert.equal(outcome.kind, "failed");
  assert.equal(outcome.code, "database_error");
});

/* ========================================================================== */
/*  Provider configuration                                                    */
/* ========================================================================== */

test("anthropic provider reports configuration from the server env only", async () => {
  const original = process.env.ANTHROPIC_API_KEY;
  try {
    delete process.env.ANTHROPIC_API_KEY;
    assert.equal(anthropicVisionProvider.isConfigured(), false);

    await assert.rejects(
      () => anthropicVisionProvider.analyse({ image: { base64: "x", mediaType: "image/jpeg" } }),
      (error) => {
        assert.equal(error.code, "not_configured");
        assert.doesNotMatch(error.message, /ANTHROPIC_API_KEY/);
        return true;
      },
    );

    process.env.ANTHROPIC_API_KEY = "   ";
    assert.equal(anthropicVisionProvider.isConfigured(), false, "whitespace is not a key");

    process.env.ANTHROPIC_API_KEY = "test-key-not-real";
    assert.equal(anthropicVisionProvider.isConfigured(), true);
  } finally {
    if (original === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = original;
  }
});

test("no secret can reach a client bundle", () => {
  const roots = ["app", "components", "lib"];
  const offenders = [];

  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;

      const source = readFileSync(full, "utf8");
      const isClient =
        source.trimStart().startsWith('"use client"') ||
        full.startsWith("components/");

      if (isClient && /ANTHROPIC|SERVICE_ROLE/.test(source)) {
        offenders.push(`${full} references a server-only secret`);
      }
      if (/NEXT_PUBLIC_[A-Z_]*(ANTHROPIC|SERVICE_ROLE|SECRET)/.test(source)) {
        offenders.push(`${full} exposes a secret through a NEXT_PUBLIC_ variable`);
      }
    }
  };

  roots.forEach(walk);
  assert.deepEqual(offenders, []);
});

test("missing public env fails loudly instead of at build time", () => {
  const env = loadTs("lib/env.ts");
  const original = process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    assert.throws(
      () => env.publicSupabaseEnv(),
      /Missing environment variable NEXT_PUBLIC_SUPABASE_URL/,
      "reading env lazily is what keeps the build independent of secrets",
    );
  } finally {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = original;
  }
});
