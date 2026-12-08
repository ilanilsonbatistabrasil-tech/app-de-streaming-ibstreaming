-- Restrict direct catalog reads to administrators and expose only the
-- profile-filtered catalog metadata through a narrowly scoped RPC.
--
-- Apply only after reconciling this branch's migration history with the
-- target Supabase project. This file is intentionally not applied automatically.

drop policy if exists "titles_read" on public.titles;
drop policy if exists "Authenticated users can read title catalog metadata" on public.title_catalog_metadata;

create or replace function public.get_catalog_with_metadata(
  p_profile uuid,
  p_region text default 'BR',
  p_q text default null,
  p_type text default null
)
returns table (
  id bigint,
  title text,
  type text,
  genre text,
  age integer,
  year integer,
  synopsis text,
  poster_url text
)
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
  select
    t.id,
    t.title,
    t.type,
    t.genre,
    t.age,
    t.year,
    m.synopsis,
    m.poster_url
  from public.titles t
  join public.title_rights r on r.title_id = t.id
  join public.profiles p
    on p.id = p_profile
   and p.user_id = (select auth.uid())
  join public.accounts a
    on a.id = (select auth.uid())
  left join public.title_catalog_metadata m on m.title_id = t.id
  where p_region = any(r.regions)
    and current_date between r.starts_on and r.ends_on
    and (a.role = 'admin' or (r.min_plan = 'premium' and a.plan_id = r.min_plan))
    and (not p.kids or t.age <= 10)
    and (p_type is null or t.type = p_type)
    and (
      p_q is null
      or (t.title || ' ' || t.genre) ilike '%' || p_q || '%'
    )
  order by t.id;
$function$;

revoke all on function public.get_catalog_with_metadata(uuid, text, text, text)
  from public, anon;
grant execute on function public.get_catalog_with_metadata(uuid, text, text, text)
  to authenticated;

-- Enforce the active entitlement at the catalog RPC boundary as well.
-- This prevents authenticated accounts without Premium from calling get_catalog
-- directly and receiving title records through PostgREST.
create or replace function public.get_catalog(
  p_profile uuid,
  p_region text default 'BR',
  p_q text default null,
  p_type text default null
)
returns setof public.titles
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
  select t.*
  from public.titles t
  join public.title_rights r on r.title_id = t.id
  join public.profiles p
    on p.id = p_profile
   and p.user_id = (select auth.uid())
  join public.accounts a
    on a.id = (select auth.uid())
  where p_region = any(r.regions)
    and current_date between r.starts_on and r.ends_on
    and (a.role = 'admin' or (r.min_plan = 'premium' and a.plan_id = r.min_plan))
    and (not p.kids or t.age <= 10)
    and (p_type is null or t.type = p_type)
    and (
      p_q is null
      or (t.title || ' ' || t.genre) ilike '%' || p_q || '%'
    )
  order by t.id;
$function$;

revoke all on function public.get_catalog(uuid, text, text, text)
  from public, anon;
grant execute on function public.get_catalog(uuid, text, text, text)
  to authenticated;

-- Existing admin-only policies remain in place for both tables. The
-- authenticated SELECT table grants can remain because RLS now limits direct
-- access to administrators, while the RPC above serves regular profiles.
