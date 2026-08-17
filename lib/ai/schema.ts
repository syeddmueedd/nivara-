/**
 * The contract NIVARA imposes on any vision provider.
 *
 * A model is an *observational assistant*. Its output is untrusted input: it is
 * parsed, type-checked, range-checked, enum-checked and clamped before a single
 * value reaches the database, and it never decides an incident's real priority —
 * the deterministic risk engine in Phase 7 does that.
 *
 * Two classes of problem, handled differently on purpose:
 *
 *   HARD FAIL  — the output is structurally wrong (missing field, wrong type,
 *                unknown enum member, confidence outside 0–1). The analysis is
 *                recorded as failed. The citizen's report and photo are kept.
 *
 *   CLAMP      — the output is well-formed but internally inconsistent or
 *                verbose (severity claimed while nothing was detected, an
 *                800-word observation). The value is corrected to something
 *                safe and the correction is recorded in `notes`, so the
 *                dashboard can show that NIVARA overrode the model.
 *
 * Clamping beats failing for inconsistency: a contradictory model answer should
 * never produce a *higher* severity than the evidence supports, but it also
 * should not throw away a usable observation.
 */

import {
  BLOCKAGE_SEVERITIES,
  EVIDENCE_QUALITIES,
  RISK_LEVELS,
  WASTE_TYPES,
  type BlockageSeverity,
  type EvidenceQuality,
  type RiskLevel,
  type WasteType,
} from "@/lib/constants";

export const MAX_OBSERVATIONS_LENGTH = 600;
export const MAX_RECOMMENDED_ACTION_LENGTH = 300;
export const MAX_ISSUE_TYPES = 4;

export type VisionAnalysis = {
  /** Did the model see a waste/blockage problem at all? */
  issue_detected: boolean;
  /** Controlled vocabulary — mirrors the public.waste_type enum. */
  issue_type: WasteType[];
  drain_visible: boolean;
  water_accumulation_visible: boolean;
  /** Mirrors public.blockage_severity. */
  severity: BlockageSeverity;
  /** 0–1 inclusive. */
  confidence: number;
  /** Mirrors public.evidence_quality — how usable the photo itself is. */
  evidence_quality: EvidenceQuality;
  observations: string;
  recommended_action: string;
  /**
   * ADVISORY ONLY. Mirrors public.risk_level so it can be compared against the
   * risk engine's verdict, but it never sets an incident's priority.
   */
  recommended_priority: RiskLevel;
};

export type VisionAnalysisValidation =
  | { ok: true; value: VisionAnalysis; notes: string[] }
  | { ok: false; issues: string[] };

/* -------------------------------------------------------------------------- */
/*  JSON extraction                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Pull a JSON object out of whatever the provider returned.
 *
 * Handles an already-parsed object (tool-use responses), a bare JSON string, a
 * ```json fenced block, and JSON with prose either side of it. Returns null when
 * nothing object-shaped can be found.
 */
export function extractJsonObject(input: unknown): unknown | null {
  if (input && typeof input === "object" && !Array.isArray(input)) return input;
  if (typeof input !== "string") return null;

  const text = input.trim();
  if (!text) return null;

  const direct = tryParse(text);
  if (direct !== undefined) return direct;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed !== undefined) return parsed;
  }

  // First balanced {...}, ignoring braces inside strings.
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        const parsed = tryParse(text.slice(start, i + 1));
        return parsed === undefined ? null : parsed;
      }
    }
  }
  return null;
}

function tryParse(text: string): unknown | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/*  Validation                                                                */
/* -------------------------------------------------------------------------- */

export function validateVisionAnalysis(input: unknown): VisionAnalysisValidation {
  const candidate = extractJsonObject(input);
  if (!candidate) {
    return { ok: false, issues: ["Response was not a JSON object."] };
  }

  const record = candidate as Record<string, unknown>;
  const issues: string[] = [];
  const notes: string[] = [];

  const bool = (key: keyof VisionAnalysis): boolean => {
    const value = record[key];
    if (typeof value !== "boolean") {
      issues.push(`\`${key}\` must be a boolean.`);
      return false;
    }
    return value;
  };

  const enumValue = <T extends string>(
    key: keyof VisionAnalysis,
    allowed: readonly T[],
  ): T => {
    const value = record[key];
    if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
      issues.push(
        `\`${key}\` must be one of: ${allowed.join(", ")}. Received ${describe(value)}.`,
      );
      return allowed[0];
    }
    return value as T;
  };

  const text = (key: keyof VisionAnalysis, maxLength: number): string => {
    const value = record[key];
    if (typeof value !== "string") {
      issues.push(`\`${key}\` must be a string.`);
      return "";
    }
    const trimmed = value.trim();
    if (!trimmed) {
      issues.push(`\`${key}\` must not be empty.`);
      return "";
    }
    if (trimmed.length > maxLength) {
      notes.push(`\`${key}\` truncated from ${trimmed.length} to ${maxLength} characters.`);
      return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
    }
    return trimmed;
  };

  const issueDetected = bool("issue_detected");
  const drainVisible = bool("drain_visible");
  const waterVisible = bool("water_accumulation_visible");

  // --- confidence: explicitly range-checked, never clamped -------------------
  const rawConfidence = record.confidence;
  let confidence = 0;
  if (typeof rawConfidence !== "number" || !Number.isFinite(rawConfidence)) {
    issues.push(`\`confidence\` must be a number. Received ${describe(rawConfidence)}.`);
  } else if (rawConfidence < 0 || rawConfidence > 1) {
    issues.push(`\`confidence\` must be between 0 and 1. Received ${rawConfidence}.`);
  } else {
    // 3 decimal places — matches numeric(4,3) on ai_observations.confidence.
    confidence = Math.round(rawConfidence * 1000) / 1000;
  }

  let severity = enumValue<BlockageSeverity>("severity", BLOCKAGE_SEVERITIES);
  const evidenceQuality = enumValue<EvidenceQuality>(
    "evidence_quality",
    EVIDENCE_QUALITIES,
  );
  let recommendedPriority = enumValue<RiskLevel>("recommended_priority", RISK_LEVELS);

  // --- issue_type: drop unknown members, keep the analysis if any survive ----
  const issueType: WasteType[] = [];
  const rawTypes = record.issue_type;
  if (!Array.isArray(rawTypes)) {
    issues.push("`issue_type` must be an array.");
  } else {
    const dropped: string[] = [];
    for (const entry of rawTypes) {
      if (typeof entry === "string" && (WASTE_TYPES as readonly string[]).includes(entry)) {
        if (!issueType.includes(entry as WasteType)) issueType.push(entry as WasteType);
      } else {
        dropped.push(describe(entry));
      }
    }
    if (dropped.length > 0) {
      notes.push(`Ignored unrecognised issue_type values: ${dropped.join(", ")}.`);
    }
    if (issueType.length > MAX_ISSUE_TYPES) {
      notes.push(`Kept the first ${MAX_ISSUE_TYPES} issue types.`);
      issueType.length = MAX_ISSUE_TYPES;
    }
    if (issueDetected && issueType.length === 0) {
      issues.push(
        "`issue_type` had no recognised values even though an issue was reported as detected.",
      );
    }
  }

  const observations = text("observations", MAX_OBSERVATIONS_LENGTH);
  const recommendedAction = text("recommended_action", MAX_RECOMMENDED_ACTION_LENGTH);

  if (issues.length > 0) return { ok: false, issues };

  // --- clamps: a well-formed but self-contradictory answer -------------------
  if (!issueDetected) {
    if (severity !== "none") {
      notes.push(
        `Severity "${severity}" was reported with issue_detected=false; clamped to "none".`,
      );
      severity = "none";
    }
    if (recommendedPriority !== "low") {
      notes.push(
        `Recommended priority "${recommendedPriority}" was reported with issue_detected=false; clamped to "low".`,
      );
      recommendedPriority = "low";
    }
    if (issueType.length > 0) {
      notes.push("Issue types were reported with issue_detected=false; discarded.");
      issueType.length = 0;
    }
  }

  return {
    ok: true,
    notes,
    value: {
      issue_detected: issueDetected,
      issue_type: issueType,
      drain_visible: drainVisible,
      water_accumulation_visible: waterVisible,
      severity,
      confidence,
      evidence_quality: evidenceQuality,
      observations,
      recommended_action: recommendedAction,
      recommended_priority: recommendedPriority,
    },
  };
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value.slice(0, 40));
  if (typeof value === "object") return Array.isArray(value) ? "an array" : "an object";
  return String(value);
}
