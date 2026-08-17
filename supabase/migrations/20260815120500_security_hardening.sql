-- =============================================================================
-- NIVARA · 007 · Security hardening
-- =============================================================================
-- Written in response to Supabase's database linter after migrations 001-006.
-- Two real findings, both fixed here rather than suppressed:
--
--  1. ERROR  security_definer_view — public.public_incidents ran with the
--            creator's rights. It was safe by construction (it only selected
--            fuzzed columns) but the privacy guarantee lived in a view
--            definition rather than in Postgres privileges.
--
--            Fix: coarse coordinates become STORED GENERATED columns, `anon`
--            gets column-level SELECT on the safe columns only, and the view
--            becomes SECURITY INVOKER. `anon` now cannot read exact lat/lng
--            even by querying /rest/v1/incidents directly — the database
--            refuses the column, not just the view.
--
--  2. WARN   SECURITY DEFINER helpers were reachable over the REST API as RPCs
--            (/rest/v1/rpc/is_admin, /rest/v1/rpc/handle_new_user, ...).
--
--            Fix: role helpers move into a `private` schema that PostgREST does
--            not expose, and EXECUTE is revoked from anon/authenticated on the
--            trigger functions, which are only ever called by their triggers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Private schema for role helpers (not exposed by the REST API)
-- -----------------------------------------------------------------------------
create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create or replace function private.auth_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

create or replace function private.is_authority()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('authority', 'admin')
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

-- RLS policies evaluate these as the querying user, so `authenticated` needs
-- EXECUTE. `anon` never does — it only reads the public view.
revoke all on function private.auth_role()    from public;
revoke all on function private.is_authority() from public;
revoke all on function private.is_admin()     from public;

grant execute on function private.auth_role()    to authenticated, service_role;
grant execute on function private.is_authority() to authenticated, service_role;
grant execute on function private.is_admin()     to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Repoint the role-change guard, then retire the public helpers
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
     and not private.is_admin()
  then
    raise exception 'Only an admin can change a profile role.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Recreate every policy that referenced public.is_authority/is_admin
-- -----------------------------------------------------------------------------
drop policy if exists "profiles: authority reads all"   on public.profiles;
drop policy if exists "profiles: admin manages all"     on public.profiles;
drop policy if exists "area_context: admin manages"     on public.area_context;
drop policy if exists "reports: authority reads all"    on public.reports;
drop policy if exists "reports: admin manages all"      on public.reports;
drop policy if exists "ai_observations: authority reads all"      on public.ai_observations;
drop policy if exists "incidents: authority reads all"            on public.incidents;
drop policy if exists "incidents: authority updates"              on public.incidents;
drop policy if exists "incident_reports: authority reads all"     on public.incident_reports;
drop policy if exists "risk_score_factors: authority reads all"   on public.risk_score_factors;
drop policy if exists "audit_log: authority reads"                on public.audit_log;
drop policy if exists "report images: authority reads all"        on storage.objects;
drop policy if exists "report images: admin deletes"              on storage.objects;

create policy "profiles: authority reads all"
  on public.profiles for select to authenticated
  using (private.is_authority());

create policy "profiles: admin manages all"
  on public.profiles for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy "area_context: admin manages"
  on public.area_context for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy "reports: authority reads all"
  on public.reports for select to authenticated
  using (private.is_authority());

create policy "reports: admin manages all"
  on public.reports for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy "ai_observations: authority reads all"
  on public.ai_observations for select to authenticated
  using (private.is_authority());

create policy "incidents: authority reads all"
  on public.incidents for select to authenticated
  using (private.is_authority());

create policy "incidents: authority updates"
  on public.incidents for update to authenticated
  using (private.is_authority()) with check (private.is_authority());

create policy "incident_reports: authority reads all"
  on public.incident_reports for select to authenticated
  using (private.is_authority());

create policy "risk_score_factors: authority reads all"
  on public.risk_score_factors for select to authenticated
  using (private.is_authority());

create policy "audit_log: authority reads"
  on public.audit_log for select to authenticated
  using (private.is_authority());

create policy "report images: authority reads all"
  on storage.objects for select to authenticated
  using (bucket_id = 'report-images' and private.is_authority());

create policy "report images: admin deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'report-images' and private.is_admin());

drop function if exists public.auth_role();
drop function if exists public.is_authority();
drop function if exists public.is_admin();

-- -----------------------------------------------------------------------------
-- 4. Trigger functions are never called directly — take them off the REST API
-- -----------------------------------------------------------------------------
revoke all on function public.handle_new_user()            from public, anon, authenticated;
revoke all on function public.guard_profile_role_change()  from public, anon, authenticated;
revoke all on function public.set_updated_at()             from public, anon, authenticated;
revoke all on function public.sync_incident_risk_level()   from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Privacy enforced by column privileges, not by a view definition
-- -----------------------------------------------------------------------------
drop view if exists public.public_incidents;

alter table public.incidents
  add column approx_lat numeric(9, 3) generated always as (round(lat::numeric, 3)) stored,
  add column approx_lng numeric(9, 3) generated always as (round(lng::numeric, 3)) stored;

comment on column public.incidents.approx_lat is
  'Latitude rounded to ~110 m. The only latitude anon is permitted to read.';
comment on column public.incidents.approx_lng is
  'Longitude rounded to ~110 m. The only longitude anon is permitted to read.';

-- anon loses everything, then gets back exactly the safe columns.
revoke all on public.incidents    from anon;
revoke all on public.area_context from anon;

grant select (
  id, reference, title, primary_waste_type, risk_level, status,
  approx_lat, approx_lng, area_id, report_count,
  first_reported_at, last_reported_at, is_simulated
) on public.incidents to anon;

grant select (id, name, city) on public.area_context to anon;

create policy "incidents: anonymous reads open incidents"
  on public.incidents for select to anon
  using (status <> 'rejected');

create policy "area_context: anonymous reads ward names"
  on public.area_context for select to anon
  using (true);

create view public.public_incidents
with (security_invoker = true)
as
select
  i.id,
  i.reference,
  i.title,
  i.primary_waste_type,
  i.risk_level,
  i.status,
  i.approx_lat,
  i.approx_lng,
  a.name as area_name,
  a.city as city,
  i.report_count,
  i.first_reported_at,
  i.last_reported_at,
  i.is_simulated
from public.incidents i
left join public.area_context a on a.id = i.area_id
where i.status <> 'rejected';

comment on view public.public_incidents is
  'Public map feed. SECURITY INVOKER: anon can only see these columns because '
  'anon holds column-level SELECT on exactly them. Exact coordinates, reporter '
  'identity, assignment and resolution notes are unreachable by anon even '
  'through a direct table query.';

grant select on public.public_incidents to anon, authenticated;
