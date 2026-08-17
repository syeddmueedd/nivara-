/**
 * NIVARA's transparent risk engine.
 *
 * A pure function. No clock, no database, no network — the same input always
 * produces the same score, which is what makes a score reproducible from the
 * rows stored in `risk_score_factors`.
 *
 * Weights come from `RISK_FACTOR_META` in lib/constants.ts and sum to 100:
 *   blockage severity 30 · standing water 20 · repeated reports 20 ·
 *   recurrence 15 · area context 15
 *
 * The bands come from `riskLevelFromScore`, which mirrors
 * `public.risk_level_for_score()` in SQL. There is deliberately no second
 * definition of the bands anywhere in this file.
 *
 * The AI's `recommended_priority` is carried through for comparison and is
 * never an input to the arithmetic. A test asserts that changing it cannot
 * change the score.
 *
 * These are prototype weights defined for this project. They are not an
 * official municipal standard and must never be presented as one.
 */

import {
  DUPLICATE_RADIUS_METRES,
  DUPLICATE_WINDOW_HOURS,
  RECURRENCE_RADIUS_METRES,
  RECURRENCE_WINDOW_DAYS,
  RISK_FACTOR_KEYS,
  RISK_FACTOR_META,
  riskLevelFromScore,
  type BlockageSeverity,
  type EvidenceQuality,
  type RiskFactorKey,
  type RiskLevel,
} from "@/lib/constants";

/* -------------------------------------------------------------------------- */
/*  Inputs                                                                    */
/* -------------------------------------------------------------------------- */

export type RiskObservationInput = {
  blockageSeverity: BlockageSeverity | null;
  waterAccumulationVisible: boolean | null;
  evidenceQuality: EvidenceQuality | null;
  confidence: number | null;
  /** Reference only. Never contributes to the score. */
  recommendedPriority: RiskLevel | null;
};

export type RiskAreaInput = {
  name: string;
  /** 0 = excellent drainage, 10 = very poor. */
  drainageDensityScore: number;
  /** 0 = never waterlogs, 10 = waterlogs in most heavy rain. */
  historicalWaterloggingScore: number;
};

export type RiskInput = {
  /** Null when the vision analysis has not run or failed. */
  observation: RiskObservationInput | null;
  /** Reports of this drain inside the duplicate window, including the first. */
  supportingReportCount: number;
  /** Previously resolved incidents at this location inside the recurrence window. */
  priorResolvedIncidents: number;
  /** Null until the report is matched to a ward. */
  area: RiskAreaInput | null;
};

/* -------------------------------------------------------------------------- */
/*  Output                                                                    */
/* -------------------------------------------------------------------------- */

export type RiskFactorResult = {
  key: RiskFactorKey;
  label: string;
  /** Maximum points this factor can contribute. */
  weight: number;
  /** 0–1, before weighting. Stored so the arithmetic can be re-checked. */
  normalized: number;
  /** Points actually awarded: round(weight × normalized). */
  points: number;
  /** The input that produced the points, as displayed text. */
  rawValue: string;
  /** Written for an authority dashboard, not for a developer. */
  explanation: string;
};

export type RiskScoreResult = {
  totalScore: number;
  riskLevel: RiskLevel;
  factors: RiskFactorResult[];
  /** Carried through for comparison in the dashboard. */
  aiRecommendedPriority: RiskLevel | null;
  /** Null when there is no AI suggestion to compare against. */
  agreesWithAi: boolean | null;
};

/* -------------------------------------------------------------------------- */
/*  Normalisation tables — every step is a documented constant                */
/* -------------------------------------------------------------------------- */

const SEVERITY_NORMAL: Record<BlockageSeverity, number> = {
  none: 0,
  low: 0.25,
  moderate: 0.5,
  high: 0.8,
  severe: 1,
};

const SEVERITY_PHRASE: Record<BlockageSeverity, string> = {
  none: "No blockage was visible in the submitted image.",
  low: "Light waste around the drain in the submitted image.",
  moderate: "Partial blockage visible in the submitted image.",
  high: "Significant blockage visible in the submitted image.",
  severe: "Severe blockage detected in the submitted image.",
};

/**
 * A severe reading from a dark, blurred or low-confidence photo is worth less
 * than the same reading from a clear one. Applied as a single documented
 * multiplier so the effect stays visible in the stored explanation.
 */
const WEAK_EVIDENCE_MULTIPLIER = 0.7;
const WEAK_CONFIDENCE_THRESHOLD = 0.4;

/** Reports of the same drain inside the duplicate window. */
const REPEAT_NORMAL: Array<{ atLeast: number; value: number }> = [
  { atLeast: 5, value: 1 },
  { atLeast: 4, value: 0.9 },
  { atLeast: 3, value: 0.7 },
  { atLeast: 2, value: 0.4 },
  { atLeast: 0, value: 0 },
];

/** Previously resolved incidents at the same location. */
const RECURRENCE_NORMAL: Array<{ atLeast: number; value: number }> = [
  { atLeast: 3, value: 1 },
  { atLeast: 2, value: 0.75 },
  { atLeast: 1, value: 0.5 },
  { atLeast: 0, value: 0 },
];

function step(
  table: Array<{ atLeast: number; value: number }>,
  count: number,
): number {
  for (const row of table) {
    if (count >= row.atLeast) return row.value;
  }
  return 0;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/* -------------------------------------------------------------------------- */
/*  The engine                                                                */
/* -------------------------------------------------------------------------- */

export function computeRiskScore(input: RiskInput): RiskScoreResult {
  const factors: RiskFactorResult[] = [
    scoreBlockageSeverity(input),
    scoreWaterAccumulation(input),
    scoreRepeatedReports(input),
    scoreRecurrence(input),
    scoreAreaContext(input),
  ];

  // Weights sum to 100 and every normalised value is clamped to 0–1, so the sum
  // cannot exceed 100. The clamp is a guard against a future weight edit.
  const rawTotal = factors.reduce((total, factor) => total + factor.points, 0);
  const totalScore = Math.min(100, Math.max(0, rawTotal));
  const riskLevel = riskLevelFromScore(totalScore);

  const aiRecommendedPriority = input.observation?.recommendedPriority ?? null;

  return {
    totalScore,
    riskLevel,
    factors,
    aiRecommendedPriority,
    agreesWithAi:
      aiRecommendedPriority === null ? null : aiRecommendedPriority === riskLevel,
  };
}

/** Guarantees factor order matches RISK_FACTOR_KEYS — asserted by a test. */
export const RISK_FACTOR_ORDER: readonly RiskFactorKey[] = RISK_FACTOR_KEYS;

/* -------------------------------------------------------------------------- */

function build(
  key: RiskFactorKey,
  normalized: number,
  rawValue: string,
  explanation: string,
): RiskFactorResult {
  const meta = RISK_FACTOR_META[key];
  const safeNormalized = clamp01(normalized);
  return {
    key,
    label: meta.label,
    weight: meta.maxPoints,
    normalized: Math.round(safeNormalized * 1000) / 1000,
    points: Math.round(meta.maxPoints * safeNormalized),
    rawValue,
    explanation,
  };
}

function scoreBlockageSeverity(input: RiskInput): RiskFactorResult {
  const observation = input.observation;

  if (!observation || observation.blockageSeverity === null) {
    return build(
      "blockage_severity",
      0,
      "no analysis",
      "No image analysis is available for this report, so no blockage points were awarded.",
    );
  }

  const severity = observation.blockageSeverity;
  const base = SEVERITY_NORMAL[severity];

  const weakEvidence =
    observation.evidenceQuality === "low" ||
    (observation.confidence !== null &&
      observation.confidence < WEAK_CONFIDENCE_THRESHOLD);

  const normalized = weakEvidence ? base * WEAK_EVIDENCE_MULTIPLIER : base;

  const explanation = weakEvidence
    ? `${SEVERITY_PHRASE[severity]} The photo was hard to read, so this factor was reduced to ${Math.round(WEAK_EVIDENCE_MULTIPLIER * 100)}% of its usual contribution.`
    : SEVERITY_PHRASE[severity];

  return build("blockage_severity", normalized, severity, explanation);
}

function scoreWaterAccumulation(input: RiskInput): RiskFactorResult {
  const visible = input.observation?.waterAccumulationVisible ?? null;

  if (visible === null) {
    return build(
      "water_accumulation",
      0,
      "unknown",
      "Standing water could not be assessed for this report.",
    );
  }

  return visible
    ? build(
        "water_accumulation",
        1,
        "visible",
        "Standing water is visible, so the blockage is already affecting drainage.",
      )
    : build(
        "water_accumulation",
        0,
        "not visible",
        "No standing water was visible, so drainage has not yet failed here.",
      );
}

function scoreRepeatedReports(input: RiskInput): RiskFactorResult {
  const count = Math.max(0, Math.trunc(input.supportingReportCount));
  const normalized = step(REPEAT_NORMAL, count);

  const explanation =
    count <= 1
      ? `A single report of this drain in the last ${DUPLICATE_WINDOW_HOURS} hours.`
      : `${count} separate reports of this drain within ${DUPLICATE_RADIUS_METRES} m in the last ${DUPLICATE_WINDOW_HOURS} hours.`;

  return build("repeated_reports", normalized, `${count} reports`, explanation);
}

function scoreRecurrence(input: RiskInput): RiskFactorResult {
  const count = Math.max(0, Math.trunc(input.priorResolvedIncidents));
  const normalized = step(RECURRENCE_NORMAL, count);

  const explanation =
    count === 0
      ? `No previously resolved blockage at this location in the last ${RECURRENCE_WINDOW_DAYS} days.`
      : `This location has been cleared ${count} time${count === 1 ? "" : "s"} within ${RECURRENCE_RADIUS_METRES} m in the last ${RECURRENCE_WINDOW_DAYS} days and is blocked again.`;

  return build("recurrence", normalized, `${count} prior clearances`, explanation);
}

function scoreAreaContext(input: RiskInput): RiskFactorResult {
  const area = input.area;

  if (!area) {
    return build(
      "area_context",
      0,
      "no ward matched",
      "This report has not been matched to a ward, so no area context was applied.",
    );
  }

  const drainage = clampScore(area.drainageDensityScore);
  const waterlogging = clampScore(area.historicalWaterloggingScore);
  const normalized = (drainage + waterlogging) / 20;

  return build(
    "area_context",
    normalized,
    `drainage ${drainage}/10, waterlogging ${waterlogging}/10`,
    `${area.name} has a recorded drainage burden of ${drainage}/10 and a waterlogging history of ${waterlogging}/10.`,
  );
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(10, Math.max(0, Math.round(value)));
}
