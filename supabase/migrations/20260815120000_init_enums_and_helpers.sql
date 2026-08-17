-- =============================================================================
-- NIVARA · 001 · Enums and helper functions
-- =============================================================================
-- Vocabulary shared by the database, the API routes and lib/constants.ts.
-- If an enum changes here it MUST change in lib/constants.ts in the same commit.
-- =============================================================================

-- --- Roles -------------------------------------------------------------------
create type public.user_role as enum ('citizen', 'authority', 'admin');

-- --- Report lifecycle (AI processing state of a single submission) -----------
create type public.report_status as enum (
  'submitted',
  'analyzing',
  'analyzed',
  'analysis_failed'
);

-- --- Incident lifecycle (what an authority acts on) --------------------------
create type public.incident_status as enum (
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'resolved',
  'rejected'
);

-- --- Risk ---------------------------------------------------------------------
create type public.risk_level as enum ('low', 'medium', 'high', 'critical');

-- --- AI observation vocabulary ------------------------------------------------
create type public.blockage_severity as enum (
  'none',
  'low',
  'moderate',
  'high',
  'severe'
);

create type public.evidence_quality as enum ('low', 'medium', 'high');

create type public.waste_type as enum (
  'plastic',
  'organic',
  'construction_debris',
  'sewage',
  'silt',
  'mixed',
  'other'
);

-- =============================================================================
-- Helper functions
-- =============================================================================

-- Keeps updated_at honest without the application having to remember.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at is
  'BEFORE UPDATE trigger: stamps updated_at.';

-- Risk band lookup. MUST stay identical to riskLevelFromScore() in
-- lib/constants.ts: 0-30 low, 31-60 medium, 61-80 high, 81-100 critical.
create or replace function public.risk_level_for_score(score integer)
returns public.risk_level
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when coalesce(score, 0) >= 81 then 'critical'::public.risk_level
    when score >= 61 then 'high'::public.risk_level
    when score >= 31 then 'medium'::public.risk_level
    else 'low'::public.risk_level
  end;
$$;

comment on function public.risk_level_for_score is
  'Prototype risk bands for NIVARA. Not an official municipal standard.';

-- NOTE: the role-inspection helpers (auth_role, is_authority, is_admin) read
-- public.profiles, so they cannot be defined here — a LANGUAGE SQL body is
-- parsed at creation time and public.profiles does not exist yet. They live in
-- 003_init_role_helpers.sql, immediately after the tables are created.

-- Great-circle distance in metres. Used by duplicate detection (Phase 8) so the
-- MVP does not need PostGIS.
create or replace function public.distance_metres(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns double precision
language sql
immutable
security invoker
set search_path = ''
as $$
  select 6371000 * 2 * asin(
    sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2))
        * power(sin(radians(lng2 - lng1) / 2), 2)
    )
  );
$$;

comment on function public.distance_metres is
  'Haversine distance in metres. Adequate for neighbourhood-scale duplicate detection.';
