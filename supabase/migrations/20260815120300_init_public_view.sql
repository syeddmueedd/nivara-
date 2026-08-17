-- =============================================================================
-- NIVARA · 005 · Safe public incident view
-- =============================================================================
-- The public map must show that a problem exists somewhere without revealing
-- who reported it or the exact doorstep it is outside.
--
-- Dropped from the public projection:
--   reporter identity, image paths, exact coordinates, assignment,
--   resolution notes, per-factor risk breakdown.
--
-- Coordinates are rounded to 3 decimal places (~110 m) so the map is still
-- useful at neighbourhood zoom while no single property is identifiable.
-- Authority users read public.incidents directly and see exact coordinates.
-- =============================================================================

create view public.public_incidents
with (security_invoker = false)
as
select
  i.id,
  i.reference,
  i.title,
  i.primary_waste_type,
  i.risk_level,
  i.status,
  -- Deliberately coarse. Never join this back to reports.
  round(i.lat::numeric, 3) as approx_lat,
  round(i.lng::numeric, 3) as approx_lng,
  a.name  as area_name,
  a.city  as city,
  i.report_count,
  i.first_reported_at,
  i.last_reported_at,
  i.is_simulated
from public.incidents i
left join public.area_context a on a.id = i.area_id
where i.status <> 'rejected';

comment on view public.public_incidents is
  'Fuzzed, PII-free projection of incidents for the public map. Intentionally '
  'runs with the definer''s rights so anonymous visitors can read aggregate '
  'civic data without being granted access to the incidents table itself. '
  'Every column here has been reviewed as safe to publish.';

-- anon and authenticated may read the view; neither is granted the base table.
grant select on public.public_incidents to anon, authenticated;
