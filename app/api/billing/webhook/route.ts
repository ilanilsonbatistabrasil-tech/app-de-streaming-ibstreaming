import { NextRequest, NextResponse } from 'next/server'
import {
  assertMercadoPagoPreapprovalIdentity,
  getAuthorizedPayment,
  getExpectedMercadoPagoIdentity,
  getPayment,
  getPreapproval,
  verifyMercadoPagoWebhookSignature,
  type MercadoPagoPayment,
  type MercadoPagoPreapproval,
} from '@/lib/mercadopago/server'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type WebhookPayload = {
  id?: string | number
  type?: string
  action?: string
  data?: { id?: string | number }
}

type AdminClient = ReturnType<typeof createAdminClient>

const SUPPORTED_EVENTS = new Set([
  'subscription_preapproval',
  'subscription_authorized_payment',
  'payment',
])

const PAYMENT_STATUSES = new Set([
  'pending',
  'approved',
  'authorized',
  'in_process',
  'in_mediation',
  'rejected',
  'cancelled',
  'refunded',
  'charged_back',
])

function sameAmount(value: number | string | null | undefined, expected: number): boolean {
  const amount = Number(value)
  return Number.isFinite(amount) && Math.round(amount * 100) === Math.round(expected * 100)
}

function assertSubscriptionMatches(
  preapproval: MercadoPagoPreapproval,
  subscription: {
    account_id: string
    amount: number | string
    currency: string
    payer_email: string
  },
  expected: { applicationId: string; collectorId: string },
): void {
  assertMercadoPagoPreapprovalIdentity(preapproval, {
    applicationId: expected.applicationId,
    collectorId: expected.collectorId,
  })

  if (preapproval.external_reference !== subscription.account_id ||
      !sameAmount(preapproval.auto_recurring?.transaction_amount, Number(subscription.amount)) ||
      preapproval.auto_recurring?.currency_id !== subscription.currency ||
      subscription.currency !== IBSTREAMING_PREMIUM_PLAN.currency ||
      !sameAmount(subscription.amount, IBSTREAMING_PREMIUM_PLAN.amount)) {
    throw new Error('A assinatura do provedor não corresponde à conta e ao plano registrados.')
  }

  if (preapproval.payer_email &&
      preapproval.payer_email.toLowerCase() !== subscription.payer_email.toLowerCase()) {
    throw new Error('O e-mail do pagador não corresponde à tentativa registrada.')
  }
}

async function finishEvent(admin: AdminClient, requestId: string, status: 'processed' | 'failed', message?: string) {
  const { error } = await admin
    .from('mercadopago_webhook_events')
    .update({
      processing_status: status,
      processed_at: status === 'processed' ? new Date().toISOString() : null,
      last_error: message ?? null,
    })
    .eq('request_id', requestId)

  if (error) throw new Error('Não foi possível atualizar o histórico de notificações.')
}

async function findInternalSubscription(admin: AdminClient, preapprovalId: string) {
  const { data, error } = await admin
    .from('billing_subscriptions')
    .select('id,account_id,plan_id,amount,currency,payer_email,status,current_period_start,current_period_end')
    .eq('provider_preapproval_id', preapprovalId)
    .maybeSingle()

  if (error) throw new Error('Não foi possível localizar a assinatura IBSTREAMING.')
  return data
}

async function verifyProviderPreapproval(
  preapprovalId: string,
  expected: { applicationId: string; collectorId: string },
) {
  const preapproval = await getPreapproval(preapprovalId)
  assertMercadoPagoPreapprovalIdentity(preapproval, expected)
  return preapproval
}

function addOneCalendarMonth(value: string): Date {
  const date = new Date(value)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + 1)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date
}

/**
 * Recalculate Premium from an approved payment's paid period, not from the
 * recurring authorization status. Cancellation/pause/rejection stops renewal
 * but preserves access until the already-paid period ends.
 */
async function reconcileAccountEntitlement(admin: AdminClient, accountId: string): Promise<void> {
  const { data: account, error: accountError } = await admin
    .from('accounts')
    .select('role')
    .eq('id', accountId)
    .maybeSingle()

  if (accountError || !account) {
    throw new Error('Não foi possível localizar a conta para reconciliar o Premium.')
  }
  if (account.role === 'admin') return

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from('billing_subscriptions')
    .select('id,current_period_start,current_period_end,next_payment_at')
    .eq('account_id', accountId)
    .eq('plan_id', IBSTREAMING_PREMIUM_PLAN.id)

  if (subscriptionsError) {
    throw new Error('Não foi possível consultar os períodos de assinatura.')
  }

  const subscriptionIds = (subscriptions ?? []).map((item) => item.id)
  let approvedPayments: Array<{ subscription_id: string; paid_at: string | null }> = []

  if (subscriptionIds.length) {
    const { data, error } = await admin
      .from('billing_payments')
      .select('subscription_id,paid_at')
      .eq('account_id', accountId)
      .eq('status', 'approved')
      .not('paid_at', 'is', null)
      .in('subscription_id', subscriptionIds)

    if (error) {
      throw new Error('Não foi possível verificar os pagamentos aprovados.')
    }
    approvedPayments = data ?? []
  }

  const now = Date.now()
  const hasPaidPeriod = (subscriptions ?? []).some((subscription) => {
    const payments = approvedPayments
      .filter((payment) => payment.subscription_id === subscription.id && payment.paid_at)
      .sort((a, b) => Date.parse(b.paid_at!) - Date.parse(a.paid_at!))
    const latestPayment = payments[0]
    if (!latestPayment?.paid_at) return false

    const paidAt = Date.parse(latestPayment.paid_at)
    const periodStart = subscription.current_period_start
      ? Date.parse(subscription.current_period_start)
      : paidAt
    if (!Number.isFinite(paidAt) || !Number.isFinite(periodStart) || paidAt < periodStart) return false

    const storedEnd = subscription.current_period_end ?? subscription.next_payment_at
    const storedEndMs = storedEnd ? Date.parse(storedEnd) : Number.NaN
    const periodEnd = Number.isFinite(storedEndMs) && storedEndMs > paidAt
      ? storedEndMs
      : addOneCalendarMonth(latestPayment.paid_at).getTime()

    return now >= paidAt && now < periodEnd
  })

  const { error: entitlementError } = await admin
    .from('accounts')
    .update({ plan_id: hasPaidPeriod ? IBSTREAMING_PREMIUM_PLAN.id : null })
    .eq('id', accountId)
    .neq('role', 'admin')

  if (entitlementError) {
    throw new Error('Não foi possível atualizar o acesso Premium da conta.')
  }
}

async function processPreapprovalEvent(
  admin: AdminClient,
  preapprovalId: string,
  expected: { applicationId: string; collectorId: string },
): Promise<void> {
  const preapproval = await verifyProviderPreapproval(preapprovalId, expected)
  const subscription = await findInternalSubscription(admin, preapproval.id)
  if (!subscription) return

  assertSubscriptionMatches(preapproval, subscription, expected)

  const allowedStatuses = ['authorized', 'paused', 'cancelled', 'pending', 'rejected', 'expired']
  if (!allowedStatuses.includes(preapproval.status)) {
    throw new Error('Status de assinatura não reconhecido; o acesso não foi alterado.')
  }

  const now = new Date().toISOString()
  const { error } = await admin
    .from('billing_subscriptions')
    .update({
      status: preapproval.status,
      next_payment_at: preapproval.next_payment_date ?? null,
      ...(preapproval.status === 'authorized' ? { authorized_at: now } : {}),
      ...(preapproval.status === 'cancelled' ? { cancelled_at: now } : {}),
      last_verified_at: now,
      updated_at: now,
    })
    .eq('id', subscription.id)

  if (error) throw new Error('Não foi possível atualizar o estado da assinatura.')

  // A autorização da recorrência, isoladamente, nunca libera o plano Premium.
}

async function processVerifiedPayment(
  admin: AdminClient,
  payment: MercadoPagoPayment,
  expected: { applicationId: string; collectorId: string },
): Promise<void> {
  const preapprovalId = payment.preapproval_id
  if (!preapprovalId) return

  const providerSubscription = await verifyProviderPreapproval(preapprovalId, expected)
  const subscription = await findInternalSubscription(admin, preapprovalId)
  if (!subscription) return

  assertSubscriptionMatches(providerSubscription, subscription, expected)

  if (payment.application_id != null && String(payment.application_id) !== expected.applicationId) {
    throw new Error('O pagamento pertence a outra aplicação Mercado Pago.')
  }
  if (payment.collector_id != null && String(payment.collector_id) !== expected.collectorId) {
    throw new Error('O pagamento pertence a outra conta vendedora.')
  }
  if (payment.external_reference && payment.external_reference !== subscription.account_id) {
    throw new Error('A referência externa do pagamento não corresponde à conta.')
  }
  if (!sameAmount(payment.transaction_amount, Number(subscription.amount)) ||
      payment.currency_id !== subscription.currency ||
      subscription.plan_id !== IBSTREAMING_PREMIUM_PLAN.id) {
    throw new Error('O valor, a moeda ou o plano do pagamento não corresponde ao Premium.')
  }

  if (!PAYMENT_STATUSES.has(payment.status)) {
    throw new Error('Status de pagamento não reconhecido.')
  }

  const paymentId = String(payment.id)
  const paidAt = payment.date_approved ?? null
  const { error: paymentError } = await admin
    .from('billing_payments')
    .upsert({
      subscription_id: subscription.id,
      account_id: subscription.account_id,
      provider_payment_id: paymentId,
      status: payment.status,
      amount: Number(payment.transaction_amount),
      currency: payment.currency_id,
      paid_at: paidAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'provider_payment_id' })

  if (paymentError) throw new Error('Não foi possível registrar a cobrança recorrente.')

  if (payment.status === 'approved') {
    if (!['authorized', 'paused', 'cancelled'].includes(providerSubscription.status)) {
      throw new Error('Pagamento aprovado sem uma assinatura válida no Mercado Pago.')
    }

    const now = new Date().toISOString()
    const { error: subscriptionError } = await admin
      .from('billing_subscriptions')
      .update({
        status: providerSubscription.status,
        next_payment_at: providerSubscription.next_payment_date ?? null,
        current_period_start: paidAt ?? now,
        current_period_end: providerSubscription.next_payment_date ?? null,
        authorized_at: providerSubscription.status === 'authorized' ? now : undefined,
        last_verified_at: now,
        updated_at: now,
      })
      .eq('id', subscription.id)

    if (subscriptionError) throw new Error('Não foi possível atualizar o período da assinatura.')

    const { data: account, error: accountError } = await admin
      .from('accounts')
      .select('role')
      .eq('id', subscription.account_id)
      .maybeSingle()

    if (accountError || !account) throw new Error('A conta associada ao pagamento não foi localizada.')

    // Preserva a conta administrativa sem mudar sua role nem seu plano operacional.
    if (account.role !== 'admin') {
      const { error: entitlementError } = await admin
        .from('accounts')
        .update({ plan_id: IBSTREAMING_PREMIUM_PLAN.id })
        .eq('id', subscription.account_id)

      if (entitlementError) throw new Error('Pagamento aprovado, mas o Premium não pôde ser liberado.')
    }
    return
  }

  if (payment.status === 'refunded' || payment.status === 'charged_back') {
    const { data: account, error: accountError } = await admin
      .from('accounts')
      .select('role')
      .eq('id', subscription.account_id)
      .maybeSingle()

    if (accountError || !account) throw new Error('A conta associada ao estorno não foi localizada.')
    if (account.role === 'admin') return

    const periodStart = subscription.current_period_start
    let approvedPaymentsQuery = admin
      .from('billing_payments')
      .select('id')
      .eq('subscription_id', subscription.id)
      .eq('status', 'approved')

    if (periodStart) approvedPaymentsQuery = approvedPaymentsQuery.gte('paid_at', periodStart)

    const { data: remainingPayments, error: remainingError } = await approvedPaymentsQuery.limit(1)
    if (remainingError) throw new Error('Não foi possível verificar os pagamentos válidos restantes.')

    if (!remainingPayments?.length) {
      const { error: revokeError } = await admin
        .from('accounts')
        .update({ plan_id: null })
        .eq('id', subscription.account_id)

      if (revokeError) throw new Error('Não foi possível revogar o Premium após o estorno.')
    }
  }
}

export async function POST(request: NextRequest) {
  const url = new URL(request.url)
  const payload = await request.json().catch(() => ({})) as WebhookPayload

  // O data.id assinado é o parâmetro de consulta indicado na documentação do Mercado Pago.
  const dataId = url.searchParams.get('data.id')
  const eventType = String(payload.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '')
  const action = String(payload.action ?? '')
  const requestId = request.headers.get('x-request-id')
  const signatureHeader = request.headers.get('x-signature')

  if (!verifyMercadoPagoWebhookSignature({ dataId, requestId, signatureHeader })) {
    return NextResponse.json({ error: 'Assinatura do webhook inválida.' }, { status: 401 })
  }

  if (!requestId || !dataId || !SUPPORTED_EVENTS.has(eventType)) {
    return NextResponse.json({ received: true, ignored: true }, { status: 200 })
  }

  const admin = createAdminClient()

  try {
    const { data: priorEvent, error: priorEventError } = await admin
      .from('mercadopago_webhook_events')
      .select('processing_status,attempt_count,received_at')
      .eq('request_id', requestId)
      .maybeSingle()

    if (priorEventError) throw new Error('Não foi possível consultar o histórico do webhook.')
    if (priorEvent?.processing_status === 'processed') {
      return NextResponse.json({ received: true, duplicate: true }, { status: 200 })
    }

    const processingAge = priorEvent?.received_at
      ? Date.now() - new Date(priorEvent.received_at).getTime()
      : Number.POSITIVE_INFINITY

    if (priorEvent?.processing_status === 'processing' && processingAge < 5 * 60 * 1000) {
      return NextResponse.json({ received: true, duplicate: true }, { status: 200 })
    }

    const eventWrite = priorEvent
      ? await admin.from('mercadopago_webhook_events').update({
          resource_id: dataId,
          event_type: eventType,
          action: action || null,
          processing_status: 'processing',
          attempt_count: (priorEvent.attempt_count ?? 0) + 1,
          last_error: null,
          received_at: new Date().toISOString(),
        }).eq('request_id', requestId)
      : await admin.from('mercadopago_webhook_events').insert({
          request_id: requestId,
          resource_id: dataId,
          event_type: eventType,
          action: action || null,
          processing_status: 'processing',
          attempt_count: 1,
        })

    if (eventWrite.error) {
      if (eventWrite.error.code === '23505') {
        return NextResponse.json({ received: true, duplicate: true }, { status: 200 })
      }
      throw new Error('Não foi possível registrar o evento recebido.')
    }

    const expectedIdentity = getExpectedMercadoPagoIdentity()

    if (eventType === 'subscription_preapproval') {
      await processPreapprovalEvent(admin, dataId, expectedIdentity)
    }

    if (eventType === 'subscription_authorized_payment') {
      const invoice = await getAuthorizedPayment(dataId)
      if (!invoice.preapproval_id ||
          !sameAmount(invoice.transaction_amount, IBSTREAMING_PREMIUM_PLAN.amount) ||
          invoice.currency_id !== IBSTREAMING_PREMIUM_PLAN.currency) {
        throw new Error('A fatura recorrente não corresponde ao plano Premium.')
      }

      const internalSubscription = await findInternalSubscription(admin, invoice.preapproval_id)
      if (internalSubscription) {
        const providerSubscription = await verifyProviderPreapproval(invoice.preapproval_id, expectedIdentity)
        assertSubscriptionMatches(providerSubscription, internalSubscription, expectedIdentity)
      }

      if (invoice.payment?.id && invoice.payment.status === 'approved') {
        const payment = await getPayment(String(invoice.payment.id))
        if (payment.preapproval_id && payment.preapproval_id !== invoice.preapproval_id) {
          throw new Error('O pagamento não corresponde à fatura recorrente recebida.')
        }
        await processVerifiedPayment(admin, {
          ...payment,
          preapproval_id: payment.preapproval_id ?? invoice.preapproval_id,
          external_reference: payment.external_reference ?? String(invoice.external_reference ?? ''),
        }, expectedIdentity)
      }
    }

    if (eventType === 'payment') {
      const payment = await getPayment(dataId)
      await processVerifiedPayment(admin, payment, expectedIdentity)
    }

    await finishEvent(admin, requestId, 'processed')
    return NextResponse.json({ received: true }, { status: 200 })
  } catch (error) {
    console.error('[IBStreaming webhook] Processing failed:', error instanceof Error ? error.message : 'unknown')
    try {
      await finishEvent(admin, requestId, 'failed', 'Falha ao validar ou reconciliar o recurso no Mercado Pago.')
    } catch {
      // Mantém a resposta genérica e não expõe credenciais nem dados do provedor.
    }
    return NextResponse.json({ error: 'Evento recebido, mas não foi possível processá-lo.' }, { status: 500 })
  }
}
