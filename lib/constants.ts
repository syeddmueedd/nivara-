/**
 * NIVARA — shared constants.
 *
 * Anything that appears in more than one place (risk levels, scoring weights,
 * statuses, pipeline copy) lives here so the UI, the database and the risk
 * engine cannot drift apart.
 */

export const APP_NAME = "NIVARA";
export const APP_TAGLINE = "AI-Powered Urban Drainage & Waste Risk Intelligence";
export const APP_DESCRIPTION =
  "NIVARA turns citizen drain photos into structured AI observations, a transparent risk score, and a prioritised incident queue for civic authorities.";

/* -------------------------------------------------------------------------- */
/*  Risk levels                                                               */
/*                                                                            */
/*  Bands are fixed by the build specification:                               */
/*    0–30 Low · 31–60 Medium · 61–80 High · 81–100 Critical                   */
/*  They are mirrored by public.risk_level_for_score() in the database.        */
/* -------------------------------------------------------------------------- */

export const RISK_LEVELS = ["low", "medium", "high", "critical"] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

type RiskMeta = {
  label: string;
  /** Plain-language meaning shown in tooltips and the dashboard legend. */
  meaning: string;
  /** Inclusive lower/upper bound of the transparent risk score (0–100). */
  range: [number, number];
  /** Full class strings — Tailwind cannot see dynamically built names. */
  chip: string;
  dot: string;
  bar: string;
};

export const RISK_META: Record<RiskLevel, RiskMeta> = {
  low: {
    label: "Low",
    meaning: "Minor waste present. Routine collection is sufficient.",
    range: [0, 30],
    chip: "bg-risk-low-soft text-risk-low ring-risk-low/20",
    dot: "bg-risk-low",
    bar: "bg-risk-low",
  },
  medium: {
    label: "Medium",
    meaning: "Partial blockage forming. Schedule clearing this week.",
    range: [31, 60],
    chip: "bg-risk-medium-soft text-risk-medium ring-risk-medium/20",
    dot: "bg-risk-medium",
    bar: "bg-risk-medium",
  },
  high: {
    label: "High",
    meaning: "Significant blockage with drainage impact. Act within 48 hours.",
    range: [61, 80],
    chip: "bg-risk-high-soft text-risk-high ring-risk-high/20",
    dot: "bg-risk-high",
    bar: "bg-risk-high",
  },
  critical: {
    label: "Critical",
    meaning: "Blockage plus standing water. Dispatch immediately.",
    range: [81, 100],
    chip: "bg-risk-critical-soft text-risk-critical ring-risk-critical/20",
    dot: "bg-risk-critical",
    bar: "bg-risk-critical",
  },
};

/**
 * Map a transparent risk score (0–100) to its category.
 * Must stay identical to public.risk_level_for_score() in the database.
 */
export function riskLevelFromScore(score: number): RiskLevel {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  if (clamped >= 81) return "critical";
  if (clamped >= 61) return "high";
  if (clamped >= 31) return "medium";
  return "low";
}

/* -------------------------------------------------------------------------- */
/*  Risk engine weights                                                       */
/*                                                                            */
/*  Prototype weights defined for this project — NOT an official government    */
/*  standard. Every factor's awarded points are stored per scoring run in      */
/*  risk_score_factors so a score can be explained and reproduced.             */
/* -------------------------------------------------------------------------- */

export const RISK_FACTOR_KEYS = [
  "blockage_severity",
  "water_accumulation",
  "repeated_reports",
  "recurrence",
  "area_context",
] as const;

export type RiskFactorKey = (typeof RISK_FACTOR_KEYS)[number];

export const RISK_FACTOR_META: Record<
  RiskFactorKey,
  { label: string; maxPoints: number; rationale: string }
> = {
  blockage_severity: {
    label: "Blockage severity",
    maxPoints: 30,
    rationale: "How obstructed the drain appears in the submitted photo.",
  },
  water_accumulation: {
    label: "Standing water",
    maxPoints: 20,
    rationale: "Visible pooling means the blockage is already affecting flow.",
  },
  repeated_reports: {
    label: "Repeated reports",
    maxPoints: 20,
    rationale: "Multiple independent citizens reporting the same location.",
  },
  recurrence: {
    label: "Recurrence history",
    maxPoints: 15,
    rationale: "This location has been reported and cleared before.",
  },
  area_context: {
    label: "Area context",
    maxPoints: 15,
    rationale: "Drainage density and waterlogging history for the ward.",
  },
};

/** Sums to 100 by construction — asserted by the risk engine's unit test. */
export const RISK_MAX_SCORE = Object.values(RISK_FACTOR_META).reduce(
  (total, factor) => total + factor.maxPoints,
  0,
);

/* -------------------------------------------------------------------------- */
/*  Statuses                                                                  */
/* -------------------------------------------------------------------------- */

export const INCIDENT_STATUSES = [
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
] as const;

export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_STATUS_META: Record<
  IncidentStatus,
  { label: string; chip: string; open: boolean }
> = {
  submitted: {
    label: "Submitted",
    chip: "bg-slate-100 text-slate-700 ring-slate-200",
    open: true,
  },
  under_review: {
    label: "Under review",
    chip: "bg-brand-50 text-brand-800 ring-brand-100",
    open: true,
  },
  assigned: {
    label: "Assigned",
    chip: "bg-indigo-50 text-indigo-700 ring-indigo-100",
    open: true,
  },
  in_progress: {
    label: "In progress",
    chip: "bg-amber-50 text-amber-800 ring-amber-100",
    open: true,
  },
  resolved: {
    label: "Resolved",
    chip: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    open: false,
  },
  rejected: {
    label: "Rejected",
    chip: "bg-slate-100 text-slate-600 ring-slate-200",
    open: false,
  },
};

export const REPORT_STATUSES = [
  "submitted",
  "analyzing",
  "analyzed",
  "analysis_failed",
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_STATUS_META: Record<
  ReportStatus,
  { label: string; detail: string; chip: string }
> = {
  submitted: {
    label: "Submitted",
    detail: "Received and stored. Waiting for AI analysis.",
    chip: "bg-slate-100 text-slate-700 ring-slate-200",
  },
  analyzing: {
    label: "Analysing",
    detail: "The vision model is reading your photo.",
    chip: "bg-brand-50 text-brand-800 ring-brand-100",
  },
  analyzed: {
    label: "Analysed",
    detail: "Structured observations were extracted from your photo.",
    chip: "bg-risk-low-soft text-risk-low ring-risk-low/20",
  },
  analysis_failed: {
    label: "Analysis failed",
    detail:
      "The photo could not be analysed automatically. It still reaches the authority queue.",
    chip: "bg-risk-medium-soft text-risk-medium ring-risk-medium/20",
  },
};

export const USER_ROLES = ["citizen", "authority", "admin"] as const;

export type UserRole = (typeof USER_ROLES)[number];

/* -------------------------------------------------------------------------- */
/*  AI observation vocabulary — mirrors the database enums                    */
/* -------------------------------------------------------------------------- */

export const BLOCKAGE_SEVERITIES = [
  "none",
  "low",
  "moderate",
  "high",
  "severe",
] as const;

export type BlockageSeverity = (typeof BLOCKAGE_SEVERITIES)[number];

export const EVIDENCE_QUALITIES = ["low", "medium", "high"] as const;

export type EvidenceQuality = (typeof EVIDENCE_QUALITIES)[number];

export const WASTE_TYPES = [
  "plastic",
  "organic",
  "construction_debris",
  "sewage",
  "silt",
  "mixed",
  "other",
] as const;

export type WasteType = (typeof WASTE_TYPES)[number];

/* -------------------------------------------------------------------------- */
/*  Duplicate detection thresholds (Phase 8)                                  */
/* -------------------------------------------------------------------------- */

/** Reports within this radius of an open incident are candidate duplicates. */
export const DUPLICATE_RADIUS_METRES = 75;

/** ...and within this time window. */
export const DUPLICATE_WINDOW_HOURS = 72;

/**
 * A previously *resolved* incident within this radius and this many days counts
 * as recurrence: the drain was cleared and blocked again.
 */
export const RECURRENCE_RADIUS_METRES = 100;
export const RECURRENCE_WINDOW_DAYS = 180;

/* -------------------------------------------------------------------------- */
/*  Product pipeline (used on the landing page and in the demo script)        */
/* -------------------------------------------------------------------------- */

export const PIPELINE_STEPS = [
  {
    title: "Citizen reports",
    body: "A photo, a location and a sentence of context. Under thirty seconds on a phone.",
  },
  {
    title: "AI reads the image",
    body: "A vision model returns structured observations — waste type, blockage severity, standing water — validated against a strict schema.",
  },
  {
    title: "Transparent risk score",
    body: "A deterministic weighted engine, not a black box. Every factor that moved the score is stored alongside it.",
  },
  {
    title: "Duplicates merged",
    body: "Reports of the same drain within a radius and time window collapse into one incident instead of ten tickets.",
  },
  {
    title: "Authority acts",
    body: "A prioritised queue and a live map. Crews update status; resolution is tracked end to end.",
  },
] as const;
