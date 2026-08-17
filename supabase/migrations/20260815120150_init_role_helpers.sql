-- =============================================================================
-- NIVARA · 003 · Role inspection helpers
-- =============================================================================
-- These must be created AFTER public.profiles exists: a LANGUAGE SQL function
-- body is parsed when the function is created, so a forward reference to
-- public.profiles fails.
--
-- All three are SECURITY DEFINER on purpose. RLS policies on public.profiles
-- need to consult public.profiles to decide access; evaluating that as the
-- invoker would recurse infinitely. Each is STABLE, takes no arguments, and
-- reveals nothing beyond the calling user's own role.
-- =============================================================================

create or replace function public.auth_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid());
$$;

comment on function public.auth_role is
  'Role of the current user, or NULL when unauthenticated.';

create or replace function public.is_authority()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('authority', 'admin')
  );
$$;

comment on function public.is_authority is
  'True for authority and admin users. Gates all operational data in RLS.';

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

comment on function public.is_admin is
  'True for admin users only. Required to change a profile role.';

-- Anonymous visitors never need these; signed-in users and the server do.
revoke all on function public.auth_role()    from public;
revoke all on function public.is_authority() from public;
revoke all on function public.is_admin()     from public;

grant execute on function public.auth_role()    to authenticated, service_role;
grant execute on function public.is_authority() to authenticated, service_role;
grant execute on function public.is_admin()     to authenticated, service_role;
