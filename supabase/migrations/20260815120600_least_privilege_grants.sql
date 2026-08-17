-- =============================================================================
-- NIVARA · 008 · Least-privilege table grants
-- =============================================================================
-- Supabase grants every role full CRUD on new tables in `public` and relies on
-- RLS alone to gate access. RLS is doing its job — a production check confirmed
-- anon reads zero rows — but "no policy exists" is a weaker guarantee than "the
-- privilege was never granted". A future migration that adds a permissive
-- policy by mistake should not be one line away from exposing reporter data.
--
-- This migration removes privileges nobody legitimately needs. It changes no
-- behaviour for any supported flow; every one of them is re-verified after.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- anon: no reach into anything containing personal or operational data
-- -----------------------------------------------------------------------------
revoke all on public.profiles           from anon;
revoke all on public.reports            from anon;
revoke all on public.ai_observations    from anon;
revoke all on public.incident_reports   from anon;
revoke all on public.risk_score_factors from anon;
revoke all on public.audit_log          from anon;

-- anon keeps ONLY the column-level SELECT grants issued in migration 007.
-- Targeted revokes so those column grants survive.
revoke insert, update, delete, truncate, references, trigger
  on public.incidents from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.area_context from anon;

-- -----------------------------------------------------------------------------
-- authenticated: read-only on the tables only the server may write
--
-- These four have no write policies at all, so this is belt and braces — but it
-- means an accidental policy cannot be exploited without also re-granting the
-- privilege.
-- -----------------------------------------------------------------------------
revoke insert, update, delete, truncate on public.ai_observations    from authenticated;
revoke insert, update, delete, truncate on public.incident_reports   from authenticated;
revoke insert, update, delete, truncate on public.risk_score_factors from authenticated;
revoke insert, update, delete, truncate on public.audit_log          from authenticated;

-- Incidents are created and merged server-side; authorities only UPDATE status
-- (policy "incidents: authority updates"). Nobody deletes an incident through
-- the API.
revoke insert, delete, truncate on public.incidents from authenticated;

-- Reports are evidence: created by their owner, never edited or deleted through
-- the API. UPDATE and DELETE stay granted only because the admin-manages-all
-- policies need them; RLS still restricts those to admins.
revoke truncate on public.reports from authenticated;

-- service_role is untouched: it is the only writer for the server-side tables.
