-- =============================================================================
-- NIVARA · 004 · Row Level Security
-- =============================================================================
-- Model
--   anon           → no access to any base table. Public map data is served by
--                    the public.public_incidents view only (migration 005).
--   citizen        → own profile, own reports, and the incidents/AI/score rows
--                    that belong to their own reports.
--   authority/admin→ all operational data; may update incident status.
--   service_role   → bypasses RLS entirely. Every write to ai_observations,
--                    incidents, incident_reports, risk_score_factors and
--                    audit_log happens server-side with this role, so those
--                    tables intentionally have NO write policies.
-- =============================================================================

alter table public.profiles            enable row level security;
alter table public.area_context        enable row level security;
alter table public.reports             enable row level security;
alter table public.ai_observations     enable row level security;
alter table public.incidents           enable row level security;
alter table public.incident_reports    enable row level security;
alter table public.risk_score_factors  enable row level security;
alter table public.audit_log           enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: authority reads all"
  on public.profiles for select to authenticated
  using (public.is_authority());

-- Role escalation is blocked by the profiles_guard_role_change trigger, so a
-- citizen updating their own row cannot promote themselves.
create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "profiles: admin manages all"
  on public.profiles for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- area_context — ward metadata, no personal data.
-- -----------------------------------------------------------------------------
create policy "area_context: readable by signed-in users"
  on public.area_context for select to authenticated
  using (true);

create policy "area_context: admin manages"
  on public.area_context for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- reports
-- Citizens create and read their own. Nobody updates or deletes a report
-- through the API: submissions are evidence and stay immutable.
-- -----------------------------------------------------------------------------
create policy "reports: create own"
  on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));

create policy "reports: read own"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

create policy "reports: authority reads all"
  on public.reports for select to authenticated
  using (public.is_authority());

create policy "reports: admin manages all"
  on public.reports for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- ai_observations — visible to whoever may see the parent report.
-- -----------------------------------------------------------------------------
create policy "ai_observations: read via own report"
  on public.ai_observations for select to authenticated
  using (
    exists (
      select 1
      from public.reports r
      where r.id = ai_observations.report_id
        and r.reporter_id = (select auth.uid())
    )
  );

create policy "ai_observations: authority reads all"
  on public.ai_observations for select to authenticated
  using (public.is_authority());

-- -----------------------------------------------------------------------------
-- incidents
-- -----------------------------------------------------------------------------
create policy "incidents: authority reads all"
  on public.incidents for select to authenticated
  using (public.is_authority());

create policy "incidents: reporter reads own linked incidents"
  on public.incidents for select to authenticated
  using (
    exists (
      select 1
      from public.incident_reports ir
      join public.reports r on r.id = ir.report_id
      where ir.incident_id = incidents.id
        and r.reporter_id = (select auth.uid())
    )
  );

-- Status, assignment and resolution notes are updated from the dashboard.
create policy "incidents: authority updates"
  on public.incidents for update to authenticated
  using (public.is_authority())
  with check (public.is_authority());

-- -----------------------------------------------------------------------------
-- incident_reports
-- -----------------------------------------------------------------------------
create policy "incident_reports: authority reads all"
  on public.incident_reports for select to authenticated
  using (public.is_authority());

create policy "incident_reports: reporter reads own links"
  on public.incident_reports for select to authenticated
  using (
    exists (
      select 1
      from public.reports r
      where r.id = incident_reports.report_id
        and r.reporter_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- risk_score_factors — the "why did it score this?" record.
-- -----------------------------------------------------------------------------
create policy "risk_score_factors: authority reads all"
  on public.risk_score_factors for select to authenticated
  using (public.is_authority());

create policy "risk_score_factors: reporter reads own incident scores"
  on public.risk_score_factors for select to authenticated
  using (
    exists (
      select 1
      from public.incident_reports ir
      join public.reports r on r.id = ir.report_id
      where ir.incident_id = risk_score_factors.incident_id
        and r.reporter_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- audit_log — operational history, authority eyes only.
-- -----------------------------------------------------------------------------
create policy "audit_log: authority reads"
  on public.audit_log for select to authenticated
  using (public.is_authority());
