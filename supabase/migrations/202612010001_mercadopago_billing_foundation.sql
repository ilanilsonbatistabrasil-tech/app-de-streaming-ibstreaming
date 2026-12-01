-- IBSTREAMING: base segura para assinaturas recorrentes do Mercado Pago.
-- Esta migration cria somente a estrutura. Não configura credenciais, não chama
-- APIs externas e não concede Premium a nenhum usuário.
--
-- IMPORTANTE:
-- * Contas existentes mantêm seus valores atuais de plan_id.
-- * Novas contas deixam de receber Premium automaticamente.
-- * plan_id só pode ser alterado por um processo confiável no servidor
--   (service_role) ou por um operador com privilégios de banco.
-- * As tabelas de cobrança não ficam acessíveis diretamente pelo cliente.
--
-- Revisar no branch antes de aplicar manualmente no projeto Supabase.

begin;

-- 1) Não conceder Premium automaticamente no cadastro.
-- Mantém os valores atuais das contas existentes sem alteração.
alter table public.accounts
  alter column plan_id drop default,
  alter column plan_id drop not null;

comment on column public.accounts.plan_id is
  'Plano atualmente autorizado. NULL significa que não há plano pago ativo. Alterações somente por processo confiável no servidor.';

-- Impede que um cliente autenticado altere o próprio plano via API.
create or replace function public.prevent_client_plan_change()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.plan_id is distinct from new.plan_id
     and current_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'O plano da conta só pode ser alterado pelo serviço de cobrança.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists accounts_prevent_client_plan_change on public.accounts;
create trigger accounts_prevent_client_plan_change
before update of plan_id on public.accounts
for each row
execute function public.prevent_client_plan_change();

revoke all on function public.prevent_client_plan_change() from public, anon, authenticated;

-- 2) Estado atual da assinatura recorrente.
create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete restrict,
  plan_id text not null references public.plans(id) on update restrict on delete restrict,
  provider text not null default 'mercadopago'
    check (provider = 'mercadopago'),
  provider_preapproval_id text unique,
  checkout_idempotency_key text not null unique,
  payer_email text not null,
  status text not null default 'pending'
    check (status in (
      'pending',
      'authorized',
      'paused',
      'cancelled',
      'past_due',
      'rejected',
      'expired'
    )),
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  current_period_start timestamptz,
  current_period_end timestamptz,
  next_payment_at timestamptz,
  cancel_at_period_end boolean not null default false,
  authorized_at timestamptz,
  cancelled_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_subscriptions_period_valid
    check (
      current_period_start is null
      or current_period_end is null
      or current_period_end > current_period_start
    )
);

create index if not exists billing_subscriptions_account_created_idx
  on public.billing_subscriptions(account_id, created_at desc);

create index if not exists billing_subscriptions_status_idx
  on public.billing_subscriptions(status);

comment on table public.billing_subscriptions is
  'Registro interno de assinaturas recorrentes. Escrita e leitura operacional somente pelo servidor confiável.';

-- 3) Histórico de pagamentos. A confirmação de pagamento deve vir do servidor,
-- após consultar o recurso correspondente diretamente na API do Mercado Pago.
create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.billing_subscriptions(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  provider text not null default 'mercadopago'
    check (provider = 'mercadopago'),
  provider_payment_id text not null unique,
  status text not null
    check (status in (
      'pending',
      'approved',
      'authorized',
      'in_process',
      'in_mediation',
      'rejected',
      'cancelled',
      'refunded',
      'charged_back'
    )),
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_payments_account_created_idx
  on public.billing_payments(account_id, created_at desc);

create index if not exists billing_payments_subscription_created_idx
  on public.billing_payments(subscription_id, created_at desc);

comment on table public.billing_payments is
  'Histórico idempotente de pagamentos confirmados/consultados no Mercado Pago.';

-- 4) Registro mínimo das notificações recebidas, para deduplicação e auditoria.
-- Não armazenamos o corpo bruto do webhook, que não é necessário para reconciliar
-- o estado: o servidor consulta o recurso atual no Mercado Pago usando resource_id.
create table if not exists public.mercadopago_webhook_events (
  request_id text primary key,
  resource_id text not null,
  event_type text not null,
  action text,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processing', 'processed', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists mercadopago_webhook_events_status_received_idx
  on public.mercadopago_webhook_events(processing_status, received_at);

comment on table public.mercadopago_webhook_events is
  'Controle de idempotência e processamento dos webhooks do Mercado Pago; sem acesso direto do cliente.';

-- 5) Acesso exclusivamente pelo backend com service_role.
alter table public.billing_subscriptions enable row level security;
alter table public.billing_payments enable row level security;
alter table public.mercadopago_webhook_events enable row level security;

revoke all on table
  public.billing_subscriptions,
  public.billing_payments,
  public.mercadopago_webhook_events
from public, anon, authenticated;

grant all privileges on table
  public.billing_subscriptions,
  public.billing_payments,
  public.mercadopago_webhook_events
to service_role;

commit;
