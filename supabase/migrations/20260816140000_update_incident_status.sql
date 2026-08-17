-- =============================================================================
-- NIVARA · 011 · Incident status updates with an audit trail
-- =============================================================================
-- No schema change — every column this touches (status, resolved_at,
-- resolution_notes, assigned_to, updated_at) and the audit_log table itself
-- were already defined in migration 002, anticipating this phase. This is the
-- first phase to actually write to either of them.
--
-- Two writes, one transaction: the status change on `incidents` and the
-- append-only row on `audit_log` either both land or neither does. audit_log
-- intentionally has no policy letting any authenticated role write to it
-- directly (migration 004's "authority reads" is its only policy) — a
-- function executed by the service role is the only way in, exactly like
-- apply_risk_score and attach_report_to_incident before it.
--
-- `incidents` already carries an "authority updates" RLS policy (migration
-- 004) as a defence-in-depth backstop for any future direct write. This
-- function does not rely on that policy — it runs as service_role, which
-- bypasses RLS entirely — so it re-checks the actor's role itself, the same
-- discipline lib/supabase/admin.ts documents for every service-role caller.
-- =============================================================================

create or replace function public.update_incident_status(
  p_incident_id uuid,
  p_new_status  public.incident_status,
  p_actor_id    uuid,
  p_actor_role  public.user_role,
  p_note        text default null
)
returns table (
  incident_id uuid,
  new_status  public.incident_status,
  resolved_at timestamptz,
  changed     boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old  public.incidents%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_actor_role not in ('authority', 'admin') then
    raise exception 'Only an authority or admin may update incident status.'
      using errcode = '42501';
  end if;

  select * into v_old from public.incidents where id = p_incident_id;
  if not found then
    raise exception 'Incident % does not exist.', p_incident_id using errcode = '23503';
  end if;

  -- Idempotent, checked before the note requirement: resubmitting the current
  -- status is always a no-op, even without a note, so a retried request can
  -- never fail on a rule that only matters when something actually changes.
  if v_old.status = p_new_status then
    return query select v_old.id, v_old.status, v_old.resolved_at, false;
    return;
  end if;

  if p_new_status in ('resolved', 'rejected') and v_note is null then
    raise exception 'A note is required when marking an incident %.', p_new_status
      using errcode = '23514';
  end if;

  update public.incidents i
     set status           = p_new_status,
         resolved_at      = case when p_new_status = 'resolved' then now() else null end,
         resolution_notes = case
                               when p_new_status in ('resolved', 'rejected') then v_note
                               else i.resolution_notes
                             end,
         -- The first authority action on an unassigned incident claims it.
         -- Never reassigns work someone else already claimed.
         assigned_to      = coalesce(i.assigned_to, p_actor_id),
         updated_at       = now()
   where i.id = p_incident_id;

  insert into public.audit_log (
    actor_id, actor_role, action, entity_type, entity_id, from_value, to_value, note
  )
  values (
    p_actor_id, p_actor_role, 'status_change', 'incident', p_incident_id,
    jsonb_build_object('status', v_old.status),
    jsonb_build_object('status', p_new_status),
    v_note
  );

  return query
    select i.id, i.status, i.resolved_at, true
    from public.incidents i
    where i.id = p_incident_id;
end;
$$;

comment on function public.update_incident_status is
  'Updates an incident''s status, claims it for the acting authority if unassigned, '
  'and appends one audit_log row — all in one transaction. Requires an '
  'authority/admin actor and a note when resolving or rejecting. Idempotent: '
  'resubmitting the current status is a no-op.';

-- Privilege, not just policy. A citizen must never be able to change an
-- incident's status or write to the audit trail, even if a policy were
-- mis-authored later.
revoke all on function public.update_incident_status(uuid, public.incident_status, uuid, public.user_role, text)
  from public, anon, authenticated;

grant execute on function public.update_incident_status(uuid, public.incident_status, uuid, public.user_role, text)
  to service_role;
