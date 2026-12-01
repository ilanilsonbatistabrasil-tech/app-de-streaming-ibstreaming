-- IBSTREAMING: somente contas Premium podem consultar canais e programação ao vivo.
-- Administradores mantêm acesso operacional para gestão e validação do catálogo.
-- Filmes e séries já são protegidos no servidor por can_play()/get_stream().

begin;

create or replace function public.has_premium_content_access()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
  select exists (
    select 1
    from public.accounts a
    where a.id = (select auth.uid())
      and (a.plan_id = 'premium' or a.role = 'admin')
  );
$function$;

revoke all on function public.has_premium_content_access() from public;
grant execute on function public.has_premium_content_access() to authenticated;

-- O administrador mantém acesso operacional para revisar os conteúdos.
-- Contas de clientes precisam ter um plano cuja categoria alcance o mínimo do título.
create or replace function public.can_play(
  p_profile uuid,
  p_title bigint,
  p_region text default 'BR',
  p_pin text default null
)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  t public.titles%rowtype;
  r public.title_rights%rowtype;
  p public.profiles%rowtype;
  v_user_tier public.plans.tier%type;
  v_min_tier public.plans.tier%type;
begin
  select *
    into p
    from public.profiles
   where id = p_profile
     and user_id = auth.uid();

  if not found then
    return 'indisponivel';
  end if;

  select *
    into t
    from public.titles
   where id = p_title;

  select *
    into r
    from public.title_rights
   where title_id = p_title;

  if t.id is null or r.title_id is null
     or not (p_region = any(r.regions))
     or current_date not between r.starts_on and r.ends_on
  then
    return 'indisponivel';
  end if;

  if not public.is_admin() then
    select pl.tier
      into v_user_tier
      from public.accounts a
      join public.plans pl on pl.id = a.plan_id
     where a.id = p.user_id;

    if not found or v_user_tier is null then
      return 'plano';
    end if;

    select pl.tier
      into v_min_tier
      from public.plans pl
     where pl.id = r.min_plan;

    if not found or v_min_tier is null then
      return 'plano';
    end if;

    if v_user_tier < v_min_tier then
      return 'plano';
    end if;
  end if;

  if p.kids and t.age > 10 then
    return 'infantil';
  end if;

  if t.age >= 18
     and (
       p.pin_hash is null
       or not public.verify_profile_pin(
         p_profile,
         coalesce(p_pin, '')
       )
     )
  then
    return 'pin';
  end if;

  return 'ok';
end;
$function$;


drop policy if exists channels_read on public.channels;
create policy channels_read
  on public.channels
  for select
  to authenticated
  using (public.has_premium_content_access());

drop policy if exists channel_schedule_read on public.channel_schedule;
create policy channel_schedule_read
  on public.channel_schedule
  for select
  to authenticated
  using (public.has_premium_content_access());

comment on function public.has_premium_content_access() is
  'Permite reprodução e consulta de conteúdo Premium para assinantes com plan_id=premium e acesso operacional para administradores.';

commit;
