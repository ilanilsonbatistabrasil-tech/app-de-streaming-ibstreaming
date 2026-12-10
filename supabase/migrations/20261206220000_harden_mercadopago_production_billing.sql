-- IBSTREAMING Mercado Pago production hardening.
-- Apply only after review and during the separately authorized production rollout.

-- Production already accepts the 'expired' subscription status; no constraint rewrite is needed.

-- A customer may have only one live subscription attempt at a time.
create unique index if not exists billing_subscriptions_one_live_per_account
  on public.billing_subscriptions (account_id)
  where status in ('pending','authorized','paused','past_due');

-- Claim a webhook request atomically. Only one concurrent worker can own it.
create or replace function public.claim_mercadopago_webhook_event(
  p_request_id text,
  p_resource_id text,
  p_event_type text,
  p_action text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_request_id text;
begin
  if p_request_id is null or length(p_request_id) = 0
     or p_resource_id is null or length(p_resource_id) = 0
     or p_event_type is null or length(p_event_type) = 0 then
    raise exception 'Invalid Mercado Pago webhook event identifiers';
  end if;

  insert into public.mercadopago_webhook_events (
    request_id, resource_id, event_type, action,
    processing_status, attempt_count, received_at, last_error, processed_at
  ) values (
    p_request_id, p_resource_id, p_event_type, p_action,
    'processing', 1, now(), null, null
  )
  on conflict (request_id) do update set
    resource_id = excluded.resource_id,
    event_type = excluded.event_type,
    action = excluded.action,
    processing_status = 'processing',
    attempt_count = public.mercadopago_webhook_events.attempt_count + 1,
    received_at = now(),
    last_error = null,
    processed_at = null
  where public.mercadopago_webhook_events.processing_status = 'failed'
     or (
       public.mercadopago_webhook_events.processing_status = 'processing'
       and public.mercadopago_webhook_events.received_at < now() - interval '5 minutes'
     )
  returning request_id into claimed_request_id;

  return claimed_request_id is not null;
end;
$$;

-- Recalculate paid entitlement from verified, non-reversed payment records.
-- The one-month rolling window prevents an old recurring payment from keeping
-- access indefinitely after a refund or chargeback.
create or replace function public.reconcile_mercadopago_account_entitlement(
  p_account_id uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
  has_current_payment boolean;
begin
  select role into account_role
  from public.accounts
  where id = p_account_id
  for update;

  if not found or account_role = 'admin' then
    return;
  end if;

  select exists (
    select 1
    from public.billing_payments
    where account_id = p_account_id
      and status = 'approved'
      and paid_at is not null
      and paid_at >= now() - interval '1 month'
  ) into has_current_payment;

  update public.accounts
  set plan_id = case when has_current_payment then 'premium' else null end
  where id = p_account_id
    and role <> 'admin';
end;
$$;

revoke all on function public.claim_mercadopago_webhook_event(text,text,text,text) from public, anon, authenticated;
revoke all on function public.reconcile_mercadopago_account_entitlement(uuid) from public, anon, authenticated;
grant execute on function public.claim_mercadopago_webhook_event(text,text,text,text) to service_role;
grant execute on function public.reconcile_mercadopago_account_entitlement(uuid) to service_role;


-- Daily reconciliation expires access when the last paid monthly period ends,
-- even when Mercado Pago does not send another payment notification.
create or replace function public.reconcile_all_mercadopago_entitlements()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  affected integer := 0;
  account_record record;
begin
  for account_record in
    select id
    from public.accounts
    where role <> 'admin'
      and (
        plan_id = 'premium'
        or exists (
          select 1 from public.billing_payments p
          where p.account_id = accounts.id
        )
      )
  loop
    perform public.reconcile_mercadopago_account_entitlement(account_record.id);
    affected := affected + 1;
  end loop;
  return affected;
end;
$$;

revoke all on function public.reconcile_all_mercadopago_entitlements() from public, anon, authenticated;
grant execute on function public.reconcile_all_mercadopago_entitlements() to service_role;


-- Keep provider ordering so delayed webhook workers cannot overwrite newer
-- payment states (for example, a refund with an earlier approved response).
alter table public.billing_payments
  add column if not exists provider_updated_at timestamptz;

create or replace function public.record_mercadopago_payment(
  p_subscription_id uuid,
  p_account_id uuid,
  p_payment_id text,
  p_status text,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz,
  p_provider_updated_at timestamptz
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  applied_payment_id text;
  existing_subscription_id uuid;
  existing_account_id uuid;
  existing_provider_updated_at timestamptz;
begin
  if p_provider_updated_at is null then
    raise exception 'Mercado Pago payment update timestamp is required';
  end if;

  insert into public.billing_payments (
    subscription_id, account_id, provider, provider_payment_id,
    status, amount, currency, paid_at, provider_updated_at, updated_at
  ) values (
    p_subscription_id, p_account_id, 'mercadopago', p_payment_id,
    p_status, p_amount, p_currency, p_paid_at, p_provider_updated_at, now()
  )
  on conflict (provider_payment_id) do update set
    status = excluded.status,
    amount = excluded.amount,
    currency = excluded.currency,
    paid_at = excluded.paid_at,
    provider_updated_at = excluded.provider_updated_at,
    updated_at = now()
  where public.billing_payments.subscription_id = excluded.subscription_id
    and public.billing_payments.account_id = excluded.account_id
    and (
      public.billing_payments.provider_updated_at is null
      or excluded.provider_updated_at >= public.billing_payments.provider_updated_at
    )
  returning provider_payment_id into applied_payment_id;

  if applied_payment_id is not null then
    return 'applied';
  end if;

  select subscription_id, account_id, provider_updated_at
    into existing_subscription_id, existing_account_id, existing_provider_updated_at
  from public.billing_payments
  where provider_payment_id = p_payment_id;

  if not found
     or existing_subscription_id <> p_subscription_id
     or existing_account_id <> p_account_id then
    raise exception 'Mercado Pago payment ID is already bound to a different subscription';
  end if;

  if existing_provider_updated_at > p_provider_updated_at then
    return 'stale';
  end if;

  return 'stale';
end;
$$;

revoke all on function public.record_mercadopago_payment(uuid,uuid,text,text,numeric,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.record_mercadopago_payment(uuid,uuid,text,text,numeric,text,timestamptz,timestamptz) to service_role;
