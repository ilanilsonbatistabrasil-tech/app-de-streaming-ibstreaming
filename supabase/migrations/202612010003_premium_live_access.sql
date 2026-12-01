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
