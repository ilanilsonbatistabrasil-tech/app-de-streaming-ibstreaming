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
    plan_id: string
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

  if (subscription.plan_id !== IBSTREAMING_PREMIUM_PLAN.id ||
      preapproval.external_reference !== subscription.account_id ||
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

async function processPreapprovalEvent(
  admin: AdminClient,
  preapprovalId: string,
  expected: { applicationId: string; collectorId: string },
): Promise<void> {
  const preapproval = await verifyProviderPreapproval(preapprovalId, expected)
  const subscription = await findInternalSubscription(admin, preapproval.id)
  if (!subscription) throw new Error('A assinatura recebida ainda não está vinculada no IBSTREAMING; o evento precisa ser reenviado.')

  assertSubscriptionMatches(preapproval, subscription, expected)

  const allowedStatuses = ['authorized', 'paused', 'cancelled', 'pending', 'past_due', 'rejected', 'expired']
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
  if (!subscription) throw new Error('O pagamento chegou antes do vínculo interno da assinatura; o evento precisa ser reenviado.')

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
  if (payment.status === 'approved' && !payment.date_approved) {
    throw new Error('Pagamento aprovado sem data de aprovação verificável.')
  }

  // Never allow a provider payment ID to be reassigned to another account/subscription.
  const { data: priorPayment, error: priorPaymentError } = await admin
    .from('billing_payments')
    .select('subscription_id,account_id')
    .eq('provider_payment_id', paymentId)
    .maybeSingle()
  if (priorPaymentError) throw new Error('Não foi possível validar o histórico do pagamento.')
  if (priorPayment && (priorPayment.subscription_id !== subscription.id ||
      priorPayment.account_id !== subscription.account_id)) {
    throw new Error('O identificador do pagamento já está vinculado a outra conta.')
  }

  const paidAt = payment.date_approved ?? null
  const now = new Date().toISOString()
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
      updated_at: now,
    }, { onConflict: 'provider_payment_id' })

  if (paymentError) throw new Error('Não foi possível registrar a cobrança recorrente.')

  if (payment.status === 'approved') {
    if (!['authorized', 'paused', 'cancelled'].includes(providerSubscription.status)) {
      throw new Error('Pagamento aprovado sem uma assinatura válida no Mercado Pago.')
    }

    const periodStart = new Date(paidAt as string)
    const originalDay = periodStart.getUTCDate()
    const periodEnd = new Date(periodStart)
    periodEnd.setUTCDate(1)
    periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1)
    const lastDayOfTargetMonth = new Date(Date.UTC(
      periodEnd.getUTCFullYear(),
      periodEnd.getUTCMonth() + 1,
      0,
    )).getUTCDate()
    periodEnd.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth))

    const { error: subscriptionError } = await admin
      .from('billing_subscriptions')
      .update({
        status: providerSubscription.status,
        next_payment_at: providerSubscription.next_payment_date ?? null,
        current_period_start: periodStart.toISOString(),
        current_period_end: periodEnd.toISOString(),
        ...(providerSubscription.status === 'authorized' ? { authorized_at: now } : {}),
        last_verified_at: now,
        updated_at: now,
      })
      .eq('id', subscription.id)

    if (subscriptionError) throw new Error('Não foi possível atualizar o período da assinatura.')
  }

  // Recalculate entitlement after every verified state transition, including
  // rejected, cancelled, in-mediation and reversed payments.
  const { error: entitlementError } = await admin.rpc(
    'reconcile_mercadopago_account_entitlement',
    { p_account_id: subscription.account_id },
  )
  if (entitlementError) {
    throw new Error('Não foi possível reconciliar o acesso Premium com os pagamentos válidos.')
  }
}

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== 'production') {
    return NextResponse.json({ error: 'Webhook disponível somente em Produção.' }, { status: 404 })
  }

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
    const { data: claimed, error: claimError } = await admin.rpc(
      'claim_mercadopago_webhook_event',
      {
        p_request_id: requestId,
        p_resource_id: dataId,
        p_event_type: eventType,
        p_action: action || null,
      },
    )

    if (claimError) throw new Error('Não foi possível reservar o processamento do webhook.')
    if (claimed !== true) {
      return NextResponse.json({ received: true, duplicate: true }, { status: 200 })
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
      if (!internalSubscription) {
        throw new Error('A fatura recorrente ainda não está vinculada a uma assinatura IBSTREAMING.')
      }
      if (invoice.external_reference != null &&
          String(invoice.external_reference) !== internalSubscription.account_id) {
        throw new Error('A referência externa da fatura não corresponde à conta registrada.')
      }
      const providerSubscription = await verifyProviderPreapproval(invoice.preapproval_id, expectedIdentity)
      assertSubscriptionMatches(providerSubscription, internalSubscription, expectedIdentity)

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
