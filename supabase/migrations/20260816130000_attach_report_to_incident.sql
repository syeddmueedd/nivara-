-- =============================================================================
-- NIVARA · 010 · Incident matching and linking
-- =============================================================================
-- No schema change. One function, and it has to be a function rather than a
-- sequence of REST calls for two reasons the phase brief names explicitly:
--
--   RACE      "find a candidate → insert the link → update counters" as separate
--             calls lets two simultaneous reports of the same drain both find
--             nothing and both create an incident. Inside one function we can
--             take a lock and re-check, so exactly one of them creates.
--
--   ATOMICITY a half-applied link (row inserted, counters not updated) would
--             leave an incident whose report_count lies. One call, one
--             transaction, all of it or none of it.
--
-- Idempotency is structural, not defensive: `incident_reports.report_id` is the
-- primary key, so a report can belong to at most one incident, and report_count
-- is recomputed with COUNT(*) rather than incremented. Running this twice for
-- the same report is a no-op that returns the existing incident.
--
-- Thresholds are parameters with the locked defaults, and the function REFUSES
-- to widen them — a caller cannot silently merge things that are further apart
-- or older than the architecture allows.
-- =============================================================================

create or replace function public.attach_report_to_incident(
  p_report_id     uuid,
  p_radius_metres numeric default 75,
  p_window_hours  integer default 72
)
returns table (
  incident_id    uuid,
  created        boolean,
  already_linked boolean,
  distance_m     numeric,
  minutes_apart  integer,
  report_count   integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_report    public.reports%rowtype;
  v_category  public.waste_type;
  v_existing  uuid;
  v_match_id  uuid;
  v_match_dist        numeric;
  v_match_last        timestamptz;
  v_incident_id uuid;
  v_created   boolean := false;
  v_title     text;
  v_area_name text;
  v_count     integer;
  v_lat_delta double precision;
  v_lng_delta double precision;
begin
  -- The locked matching rule is a ceiling, not a suggestion.
  if p_radius_metres is null or p_radius_metres <= 0 or p_radius_metres > 75 then
    raise exception 'Match radius % m is outside the locked 0-75 m rule.', p_radius_metres
      using errcode = '22023';
  end if;
  if p_window_hours is null or p_window_hours <= 0 or p_window_hours > 72 then
    raise exception 'Match window % h is outside the locked 0-72 h rule.', p_window_hours
      using errcode = '22023';
  end if;

  select * into v_report from public.reports where id = p_report_id;
  if not found then
    raise exception 'Report % does not exist.', p_report_id using errcode = '23503';
  end if;

  -- ---------------------------------------------------------------- idempotency
  select ir.incident_id into v_existing
  from public.incident_reports ir
  where ir.report_id = p_report_id;

  if v_existing is not null then
    select i.report_count into v_count from public.incidents i where i.id = v_existing;
    return query select v_existing, false, true, null::numeric, null::integer, v_count;
    return;
  end if;

  -- ------------------------------------------------------------------- the lock
  -- Serialises attach operations for the duration of this transaction, which is
  -- a handful of indexed statements. Simple and provably free of the duplicate-
  -- incident race. At real volume this becomes a per-geocell lock; at hackathon
  -- volume a single lock is the honest, correct choice.
  perform pg_advisory_xact_lock(hashtext('nivara.attach_report_to_incident'));

  -- Another transaction may have linked this report while we waited.
  select ir.incident_id into v_existing
  from public.incident_reports ir
  where ir.report_id = p_report_id;

  if v_existing is not null then
    select i.report_count into v_count from public.incidents i where i.id = v_existing;
    return query select v_existing, false, true, null::numeric, null::integer, v_count;
    return;
  end if;

  -- ---------------------------------------------------------------- category
  -- The report's category is the first waste type its analysis identified. A
  -- report with no usable analysis has no category and is treated as
  -- compatible with anything — proximity and recency are already tight enough
  -- that a second sighting of the same drain within 75 m and 72 h is the same
  -- drain, analysed or not.
  select (o.waste_types)[1] into v_category
  from public.ai_observations o
  where o.report_id = p_report_id
    and o.analysis_error is null;

  -- ---------------------------------------------------------------- candidates
  v_lat_delta := p_radius_metres / 111320.0;
  v_lng_delta := v_lat_delta / greatest(cos(radians(v_report.lat)), 0.01);

  -- Deterministic selection, in this order:
  --   1. an exact category match beats a wildcard match
  --   2. then the closest incident
  --   3. then the most recently updated
  --   4. then the lowest id — so the result never depends on scan order
  select i.id,
         public.distance_metres(v_report.lat, v_report.lng, i.lat, i.lng),
         i.last_reported_at
    into v_match_id, v_match_dist, v_match_last
  from public.incidents i
  where i.status not in ('resolved', 'rejected')
    and i.last_reported_at between v_report.created_at - make_interval(hours => p_window_hours)
                               and v_report.created_at + make_interval(hours => p_window_hours)
    and i.lat between v_report.lat - v_lat_delta and v_report.lat + v_lat_delta
    and i.lng between v_report.lng - v_lng_delta and v_report.lng + v_lng_delta
    and (
      v_category is null
      or i.primary_waste_type is null
      or i.primary_waste_type = v_category
    )
    and public.distance_metres(v_report.lat, v_report.lng, i.lat, i.lng) <= p_radius_metres
  order by
    (v_category is not null and i.primary_waste_type = v_category) desc,
    public.distance_metres(v_report.lat, v_report.lng, i.lat, i.lng) asc,
    i.last_reported_at desc,
    i.id asc
  limit 1;

  if v_match_id is not null then
    v_incident_id := v_match_id;

    insert into public.incident_reports (report_id, incident_id, link_reason, distance_m, minutes_apart)
    values (
      p_report_id,
      v_incident_id,
      'duplicate_match',
      round(v_match_dist::numeric, 2),
      abs(extract(epoch from (v_report.created_at - v_match_last)) / 60)::integer
    );
  else
    select a.name into v_area_name
    from public.area_context a where a.id = v_report.area_id;

    v_title := 'Blocked drain · ' || coalesce(
      nullif(btrim(coalesce(v_report.address_text, '')), ''),
      v_area_name,
      to_char(v_report.lat, 'FM90.0000') || ', ' || to_char(v_report.lng, 'FM990.0000')
    );

    insert into public.incidents (
      title, primary_waste_type, lat, lng, area_id,
      first_reported_at, last_reported_at, report_count, is_simulated
    )
    values (
      left(v_title, 160), v_category, v_report.lat, v_report.lng, v_report.area_id,
      v_report.created_at, v_report.created_at, 0, v_report.is_simulated
    )
    returning id into v_incident_id;

    v_created := true;

    insert into public.incident_reports (report_id, incident_id, link_reason, distance_m, minutes_apart)
    values (p_report_id, v_incident_id, 'seed', 0, 0);
  end if;

  -- Counters are DERIVED, never incremented: re-running can not double-count.
  select count(*) into v_count
  from public.incident_reports ir
  where ir.incident_id = v_incident_id;

  update public.incidents i
     set report_count       = v_count,
         -- first_reported_at only ever moves earlier, so a back-dated report
         -- corrects it and a newer report leaves it untouched.
         first_reported_at  = least(i.first_reported_at, v_report.created_at),
         last_reported_at   = greatest(i.last_reported_at, v_report.created_at),
         primary_waste_type = coalesce(i.primary_waste_type, v_category)
   where i.id = v_incident_id;

  return query select
    v_incident_id,
    v_created,
    false,
    case when v_created then 0::numeric else round(v_match_dist::numeric, 2) end,
    case when v_created then 0 else abs(extract(epoch from (v_report.created_at - v_match_last)) / 60)::integer end,
    v_count;
end;
$$;

comment on function public.attach_report_to_incident is
  'Links a report to the nearest compatible open incident within the locked 75 m / '
  '72 h rule, or creates one. Idempotent, race-safe, service role only.';

-- Privilege, not just policy. A citizen must never be able to rewrite the
-- relationship between reports and incidents.
revoke all on function public.attach_report_to_incident(uuid, numeric, integer)
  from public, anon, authenticated;

grant execute on function public.attach_report_to_incident(uuid, numeric, integer)
  to service_role;
