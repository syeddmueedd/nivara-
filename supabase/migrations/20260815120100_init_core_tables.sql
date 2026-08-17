-- =============================================================================
-- NIVARA · 002 · Core tables
-- =============================================================================
-- profiles · area_context · reports · ai_observations · incidents
-- incident_reports · risk_score_factors · audit_log
-- =============================================================================

-- -----------------------------------------------------------------------------
-- area_context — ward / zone signals consumed by the risk engine.
-- Seeded with clearly-labelled simulated data for the demo.
-- -----------------------------------------------------------------------------
create table public.area_context (
  id                            uuid primary key default gen_random_uuid(),
  name                          text not null,
  city                          text not null,
  state                         text,
  centroid_lat                  double precision not null,
  centroid_lng                  double precision not null,
  -- 0 = excellent drainage, 10 = very poor drainage
  drainage_density_score        smallint not null default 5
                                  check (drainage_density_score between 0 and 10),
  -- 0 = never waterlogs, 10 = waterlogs in most heavy rain
  historical_waterlogging_score smallint not null default 5
                                  check (historical_waterlogging_score between 0 and 10),
  population_density_band       text check (
                                  population_density_band in ('low', 'medium', 'high', 'very_high')
                                ),
  notes                         text,
  -- Honesty rule: demo context is not real municipal data.
  is_simulated                  boolean not null default true,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  constraint area_context_lat_valid check (centroid_lat between -90 and 90),
  constraint area_context_lng_valid check (centroid_lng between -180 and 180),
  constraint area_context_name_unique unique (city, name)
);

comment on table public.area_context is
  'Ward-level context used by the risk engine. Simulated rows are flagged with is_simulated.';

-- -----------------------------------------------------------------------------
-- profiles — one row per auth user, created automatically on signup.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  full_name    text,
  phone        text,
  role         public.user_role not null default 'citizen',
  -- Authority users are scoped to the ward they operate in.
  area_id      uuid references public.area_context (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.profiles is
  'Public profile + role for every authenticated user. Role changes are admin-only.';

-- -----------------------------------------------------------------------------
-- reports — a single citizen submission.
-- -----------------------------------------------------------------------------
create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  reporter_id   uuid references public.profiles (id) on delete set null,
  -- Storage object path inside the private 'report-images' bucket.
  -- Never a public URL: the app issues short-lived signed URLs instead.
  image_path    text not null,
  description   text check (char_length(description) <= 1000),
  lat           double precision not null,
  lng           double precision not null,
  accuracy_m    numeric(8, 2),
  address_text  text,
  area_id       uuid references public.area_context (id) on delete set null,
  status        public.report_status not null default 'submitted',
  is_simulated  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint reports_lat_valid check (lat between -90 and 90),
  constraint reports_lng_valid check (lng between -180 and 180)
);

comment on table public.reports is
  'One citizen submission: photo, coordinates, description. Immutable once submitted.';

-- -----------------------------------------------------------------------------
-- ai_observations — validated structured output of the vision model.
-- One row per report. raw_response keeps the exact validated JSON for audit.
-- -----------------------------------------------------------------------------
create table public.ai_observations (
  id                          uuid primary key default gen_random_uuid(),
  report_id                   uuid not null unique
                                references public.reports (id) on delete cascade,
  drain_visible               boolean,
  waste_detected              boolean,
  waste_types                 public.waste_type[] not null default '{}',
  blockage_severity           public.blockage_severity,
  water_accumulation_visible  boolean,
  evidence_quality            public.evidence_quality,
  observations                text,
  recommended_action          text,
  -- Provenance: which model produced this, and how sure was it.
  model                       text,
  model_version               text,
  confidence                  numeric(4, 3) check (confidence between 0 and 1),
  raw_response                jsonb,
  -- Populated when the model failed or returned unusable output.
  analysis_error              text,
  analysed_at                 timestamptz,
  created_at                  timestamptz not null default now()
);

comment on table public.ai_observations is
  'Schema-validated vision model output. Never trusted to drive privileged operations directly.';

-- -----------------------------------------------------------------------------
-- incidents — the de-duplicated unit of work.
-- -----------------------------------------------------------------------------
create sequence public.incident_reference_seq;

create table public.incidents (
  id                  uuid primary key default gen_random_uuid(),
  reference           text not null unique
                        default 'NIV-' || to_char(now(), 'YYYY') || '-'
                          || lpad(nextval('public.incident_reference_seq')::text, 5, '0'),
  title               text not null,
  primary_waste_type  public.waste_type,
  -- Centroid of the member reports.
  lat                 double precision not null,
  lng                 double precision not null,
  area_id             uuid references public.area_context (id) on delete set null,
  status              public.incident_status not null default 'submitted',
  -- Transparent risk engine output. Factors live in risk_score_factors.
  risk_score          smallint not null default 0 check (risk_score between 0 and 100),
  risk_level          public.risk_level not null default 'low',
  risk_scored_at      timestamptz,
  report_count        integer not null default 0 check (report_count >= 0),
  first_reported_at   timestamptz not null default now(),
  last_reported_at    timestamptz not null default now(),
  assigned_to         uuid references public.profiles (id) on delete set null,
  resolved_at         timestamptz,
  resolution_notes    text,
  is_simulated        boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint incidents_lat_valid check (lat between -90 and 90),
  constraint incidents_lng_valid check (lng between -180 and 180),
  constraint incidents_resolved_has_timestamp check (
    (status <> 'resolved') or (resolved_at is not null)
  )
);

comment on table public.incidents is
  'De-duplicated unit of work for authorities. risk_score is a prototype metric, not an official prediction.';

-- -----------------------------------------------------------------------------
-- incident_reports — which reports were merged into which incident.
-- A report belongs to at most one incident (enforced by the primary key on
-- report_id), which is what makes duplicate detection idempotent.
-- -----------------------------------------------------------------------------
create table public.incident_reports (
  report_id      uuid primary key references public.reports (id) on delete cascade,
  incident_id    uuid not null references public.incidents (id) on delete cascade,
  -- Why this report was attached: 'seed' created the incident, 'duplicate_match'
  -- was merged into an existing one.
  link_reason    text not null default 'seed'
                   check (link_reason in ('seed', 'duplicate_match', 'manual')),
  distance_m     numeric(10, 2),
  minutes_apart  integer,
  created_at     timestamptz not null default now()
);

comment on table public.incident_reports is
  'Join table. One report maps to at most one incident, so re-running duplicate detection is safe.';

-- -----------------------------------------------------------------------------
-- risk_score_factors — the explainability record.
-- One row per factor per scoring run. Grouped by run_id so history is kept and
-- "why did this incident score 74?" is answerable from stored data alone.
-- -----------------------------------------------------------------------------
create table public.risk_score_factors (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references public.incidents (id) on delete cascade,
  run_id        uuid not null,
  factor_key    text not null check (
                  factor_key in (
                    'blockage_severity',
                    'water_accumulation',
                    'repeated_reports',
                    'recurrence',
                    'area_context'
                  )
                ),
  factor_label  text not null,
  -- The input that produced the points, stored as text for display.
  raw_value     text,
  -- Maximum points this factor can contribute.
  weight        smallint not null check (weight between 0 and 100),
  -- Points actually awarded.
  points        smallint not null check (points >= 0),
  explanation   text not null,
  -- Denormalised so a single row fully describes the run it belongs to.
  total_score   smallint not null check (total_score between 0 and 100),
  risk_level    public.risk_level not null,
  computed_at   timestamptz not null default now(),
  constraint risk_score_factors_points_within_weight check (points <= weight),
  constraint risk_score_factors_unique_per_run unique (run_id, factor_key)
);

comment on table public.risk_score_factors is
  'Per-factor breakdown of every risk scoring run. Prototype weights, documented in lib/constants.ts.';

-- -----------------------------------------------------------------------------
-- audit_log — who changed what.
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid references public.profiles (id) on delete set null,
  actor_role   public.user_role,
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  from_value   jsonb,
  to_value     jsonb,
  note         text,
  created_at   timestamptz not null default now()
);

comment on table public.audit_log is
  'Append-only operational audit trail. Written server-side only.';

-- =============================================================================
-- Indexes
-- =============================================================================

create index reports_reporter_id_idx on public.reports (reporter_id);
create index reports_created_at_idx on public.reports (created_at desc);
create index reports_status_idx on public.reports (status);
create index reports_area_id_idx on public.reports (area_id);
-- Duplicate detection scans recent reports by coarse location.
create index reports_location_idx on public.reports (lat, lng);

create index incidents_status_idx on public.incidents (status);
create index incidents_risk_idx on public.incidents (risk_score desc, last_reported_at desc);
create index incidents_area_id_idx on public.incidents (area_id);
create index incidents_location_idx on public.incidents (lat, lng);
create index incidents_assigned_to_idx on public.incidents (assigned_to);

create index incident_reports_incident_id_idx on public.incident_reports (incident_id);

create index risk_score_factors_incident_idx
  on public.risk_score_factors (incident_id, computed_at desc);

create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, created_at desc);

create index profiles_role_idx on public.profiles (role);

-- =============================================================================
-- Triggers
-- =============================================================================

create trigger area_context_set_updated_at
  before update on public.area_context
  for each row execute function public.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

create trigger incidents_set_updated_at
  before update on public.incidents
  for each row execute function public.set_updated_at();

-- Keep risk_level consistent with risk_score no matter who writes the row.
create or replace function public.sync_incident_risk_level()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.risk_level := public.risk_level_for_score(new.risk_score);
  return new;
end;
$$;

create trigger incidents_sync_risk_level
  before insert or update of risk_score on public.incidents
  for each row execute function public.sync_incident_risk_level();

-- -----------------------------------------------------------------------------
-- Create a profile automatically whenever an auth user is created.
-- SECURITY DEFINER because the signing-up user cannot yet insert into profiles.
-- The role is hard-coded to 'citizen': a user can never self-assign 'authority'
-- through signup metadata.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    'citizen'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Only an admin may change a profile's role. Without this, the "update own
-- profile" RLS policy would let any citizen promote themselves to authority.
--
-- auth.uid() is NULL when the statement does not carry a user JWT — i.e. the
-- service role in a trusted server route, a migration, or the SQL editor.
-- Those paths are already privileged and are allowed through, which is how an
-- operator promotes the first authority account. A signed-in non-admin is
-- always blocked.
-- -----------------------------------------------------------------------------
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and (select auth.uid()) is not null
     and not public.is_admin()
  then
    raise exception 'Only an admin can change a profile role.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role_change
  before update on public.profiles
  for each row execute function public.guard_profile_role_change();
