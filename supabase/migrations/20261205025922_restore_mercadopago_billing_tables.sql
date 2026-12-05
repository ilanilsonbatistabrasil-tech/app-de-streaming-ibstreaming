-- Restore the server-only Mercado Pago billing tables.
-- This migration does not create charges, subscriptions, or grant Premium access.
-- Existing tables are left untouched when already present.

begin;

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete restrict,
  plan_id text not null references public.plans(id) on update restrict on delete restrict,
  provider text not null default 'mercadopago' check (provider = 'mercadopago'),
  provider_preapproval_id text unique,
  checkout_idempotency_key text not null unique,
  payer_email text not null,
  status text not null default 'pending'
    check (status in ('pending','authorized','paused','cancelled','past_due','rejected','expired')),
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
    check (current_period_start is null or current_period_end is null or current_period_end > current_period_start)
);

create index if not exists billing_subscriptions_account_created_idx
  on public.billing_subscriptions(account_id, created_at desc);
create index if not exists billing_subscriptions_status_idx
  on public.billing_subscriptions(status);

create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.billing_subscriptions(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  provider text not null default 'mercadopago' check (provider = 'mercadopago'),
  provider_payment_id text not null unique,
  status text not null
    check (status in ('pending','approved','authorized','in_process','in_mediation','rejected','cancelled','refunded','charged_back')),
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

create table if not exists public.mercadopago_webhook_events (
  request_id text primary key,
  resource_id text not null,
  event_type text not null,
  action text,
  processing_status text not null default 'received'
    check (processing_status in ('received','processing','processed','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists mercadopago_webhook_events_status_received_idx
  on public.mercadopago_webhook_events(processing_status, received_at);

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
