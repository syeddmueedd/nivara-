-- =============================================================================
-- NIVARA · 009 · Atomic risk-score persistence
-- =============================================================================
-- No schema change. One function, added because the requirement "a failed
-- scoring run must not leave misleading partial results" cannot be met with two
-- separate REST calls: PostgREST has no client-side transaction, so an insert
-- of factor rows followed by an update of the incident can half-succeed and
-- leave either an unexplained score or an explanation with no score.
--
-- A single function call is a single transaction. Either every factor row lands
-- AND the incident is updated, or nothing happens at all.
--
-- Nothing is ever deleted. Re-scoring writes a new run_id, so the full history
-- of how an incident has been scored is preserved and auditable.
--
-- The bands are NOT redefined here: risk_level_for_score() from migration 001 is
-- the single source of truth, mirrored in TypeScript by riskLevelFromScore().
-- =============================================================================

create or replace function public.apply_risk_score(
  p_incident_id uuid,
  p_run_id uuid,
  p_total_score smallint,
  p_factors jsonb
)
returns public.risk_level
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_level public.risk_level;
begin
  if p_total_score is null or p_total_score < 0 or p_total_score > 100 then
    raise exception 'Risk score % is outside the 0-100 range.', p_total_score
      using errcode = '22003';
  end if;

  if p_factors is null
     or jsonb_typeof(p_factors) <> 'array'
     or jsonb_array_length(p_factors) = 0 then
    raise exception 'apply_risk_score requires a non-empty array of factors.'
      using errcode = '22023';
  end if;

  v_level := public.risk_level_for_score(p_total_score);

  -- The CHECK constraints on risk_score_factors (points <= weight, score range,
  -- known factor_key, one row per factor per run) are enforced here. Any
  -- violation aborts the whole call, including the incident update below.
  insert into public.risk_score_factors (
    incident_id, run_id, factor_key, factor_label, raw_value,
    weight, points, explanation, total_score, risk_level
  )
  select
    p_incident_id,
    p_run_id,
    factor ->> 'factor_key',
    factor ->> 'factor_label',
    factor ->> 'raw_value',
    (factor ->> 'weight')::smallint,
    (factor ->> 'points')::smallint,
    factor ->> 'explanation',
    p_total_score,
    v_level
  from jsonb_array_elements(p_factors) as factor;

  -- incidents.risk_level is maintained by the incidents_sync_risk_level trigger,
  -- so it is deliberately not set here.
  update public.incidents
     set risk_score = p_total_score,
         risk_scored_at = now()
   where id = p_incident_id;

  if not found then
    raise exception 'Incident % does not exist.', p_incident_id
      using errcode = '23503';
  end if;

  return v_level;
end;
$$;

comment on function public.apply_risk_score is
  'Writes one risk_score_factors row per factor and updates the incident score '
  'in a single transaction. Service role only — a citizen must never be able to '
  'write a risk score.';

-- Privilege, not just policy: no browser role can reach this at all.
revoke all on function public.apply_risk_score(uuid, uuid, smallint, jsonb)
  from public, anon, authenticated;

grant execute on function public.apply_risk_score(uuid, uuid, smallint, jsonb)
  to service_role;
