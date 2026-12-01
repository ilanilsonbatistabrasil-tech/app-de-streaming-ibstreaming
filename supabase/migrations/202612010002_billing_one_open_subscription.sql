-- Evita duas tentativas de assinatura ativas simultâneas para a mesma conta.
-- A tabela foi introduzida na migration 202612010001 e começa sem registros.
begin;

create unique index if not exists billing_subscriptions_one_open_per_account_idx
  on public.billing_subscriptions(account_id)
  where status in ('pending', 'authorized', 'paused');

commit;
