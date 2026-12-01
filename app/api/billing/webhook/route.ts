import { NextRequest, NextResponse } from 'next/server'
import {
  getPayment,
  getPreapproval,
  verifyMercadoPagoWebhookSignature,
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

export async function POST(request: NextRequest) {
  const url = new URL(request.url)
  const payload = await request.json().catch(() => ({})) as WebhookPayload
  const dataId = String(payload.data?.id ?? url.searchParams.get('data.id') ?? '')
  const eventType = String(payload.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '')
  const action = String(payload.action ?? '')
  const requestId = request.headers.get('x-request-id')
  const signatureHeader = request.headers.get('x-signature')

  if (!verifyMercadoPagoWebhookSignature({
    dataId,
    requestId,
    signatureHeader,
  })) {
    return NextResponse.json({ error: 'Assinatura do webhook inválida.' }, { status: 401 })
  }

  if (!requestId || !dataId || !['subscription_preapproval', 'payment'].includes(eventType)) {
    return NextResponse.json({ received: true, ignored: true }, { status: 200 })
  }

  try {
    const admin = createAdminClient()
    const { data: priorEvent, error: priorEventError } = await admin
      .from('mercadopago_webhook_events')
      .select('processing_status,attempt_count')
      .eq('request_id', requestId)
      .maybeSingle()

    if (priorEventError) throw new Error('Não foi possível consultar o histórico do webhook.')
    if (priorEvent?.processing_status === 'processed' || priorEvent?.processing_status === 'processing') {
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
        }).eq('request_id', requestId)
      : await admin.from('mercadopago_webhook_events').insert({
          request_id: requestId,
          resource_id: dataId,
          event_type: eventType,
          action: action || null,
          processing_status: 'processing',
          attempt_count: 1,
        })

    if (eventWrite.error) throw new Error('Não foi possível registrar o evento recebido.')

    if (eventType === 'subscription_preapproval') {
      const preapproval = await getPreapproval(dataId)
      const { data: subscription, error: lookupError } = await admin
        .from('billing_subscriptions')
        .select('id,account_id,amount,currency,status')
        .eq('provider_preapproval_id', preapproval.id)
        .maybeSingle()

      if (lookupError || !subscription) throw new Error('Assinatura interna não encontrada.')

      const allowedStatuses = ['authorized', 'paused', 'cancelled', 'pending']
      if (!allowedStatuses.includes(preapproval.status)) {
        throw new Error('Status de assinatura desconhecido; acesso mantido sem alteração.')
      }

      const { error: updateError } = await admin
        .from('billing_subscriptions')
        .update({
          status: preapproval.status,
          next_payment_at: preapproval.next_payment_date ?? null,
          last_verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...(preapproval.status === 'authorized' ? { authorized_at: new Date().toISOString() } : {}),
          ...(preapproval.status === 'cancelled' ? { cancelled_at: new Date().toISOString() } : {}),
        })
        .eq('id', subscription.id)

      if (updateError) throw new Error('Não foi possível atualizar a assinatura.')
      // A autorização da recorrência, sozinha, não concede Premium.
      // A ativação ocorre somente após uma notificação de pagamento aprovado.
    }

    if (eventType === 'payment') {
      const payment = await getPayment(dataId)
      if (payment.status !== 'approved' || payment.currency_id !== IBSTREAMING_PREMIUM_PLAN.currency ||
          Number(payment.transaction_amount) !== IBSTREAMING_PREMIUM_PLAN.amount || !payment.preapproval_id) {
        throw new Error('Pagamento não aprovado ou incompatível com o plano Premium.')
      }

      const { data: subscription, error: lookupError } = await admin
        .from('billing_subscriptions')
        .select('id,account_id,amount,currency,provider_preapproval_id')
        .eq('provider_preapproval_id', payment.preapproval_id)
        .maybeSingle()

      if (lookupError || !subscription ||
          Number(subscription.amount) !== IBSTREAMING_PREMIUM_PLAN.amount ||
          subscription.currency !== IBSTREAMING_PREMIUM_PLAN.currency) {
        throw new Error('Pagamento não corresponde a uma assinatura IBSTREAMING válida.')
      }

      const { error: paymentError } = await admin
        .from('billing_payments')
        .upsert({
          subscription_id: subscription.id,
          account_id: subscription.account_id,
          provider_payment_id: String(payment.id),
          status: 'approved',
          amount: payment.transaction_amount,
          currency: payment.currency_id,
          paid_at: payment.date_approved ?? new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'provider_payment_id' })

      if (paymentError) throw new Error('Não foi possível registrar o pagamento.')

      const providerSubscription = await getPreapproval(payment.preapproval_id)
      if (providerSubscription.status !== 'authorized') {
        throw new Error('Pagamento aprovado, mas a assinatura ainda não está autorizada.')
      }

      const { error: syncSubscriptionError } = await admin
        .from('billing_subscriptions')
        .update({
          status: 'authorized',
          next_payment_at: providerSubscription.next_payment_date ?? null,
          authorized_at: new Date().toISOString(),
          last_verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', subscription.id)

      if (syncSubscriptionError) throw new Error('Não foi possível confirmar o estado da assinatura.')

      const paidAt = payment.date_approved ?? new Date().toISOString()
      const periodEnd = providerSubscription.next_payment_date ?? null
      const { error: entitlementError } = await admin
        .from('accounts')
        .update({ plan_id: IBSTREAMING_PREMIUM_PLAN.id })
        .eq('id', subscription.account_id)

      if (entitlementError) throw new Error('Pagamento confirmado, mas não foi possível atualizar o plano.')
      await admin
        .from('billing_subscriptions')
        .update({
          current_period_start: paidAt,
          current_period_end: periodEnd,
          last_verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', subscription.id)
    }

    await admin
      .from('mercadopago_webhook_events')
      .update({ processing_status: 'processed', processed_at: new Date().toISOString() })
      .eq('request_id', requestId)

    return NextResponse.json({ received: true }, { status: 200 })
  } catch (error) {
    console.error('[IBStreaming webhook] Processing failed:', error instanceof Error ? error.message : 'unknown')
    try {
      const admin = createAdminClient()
      await admin
        .from('mercadopago_webhook_events')
        .update({
          processing_status: 'failed',
          last_error: 'Falha ao validar ou reconciliar recurso no Mercado Pago.',
        })
        .eq('request_id', requestId)
    } catch {
      // Keep the webhook response generic; never expose credentials or provider payloads.
    }
    return NextResponse.json({ error: 'Evento recebido, mas não foi possível processá-lo.' }, { status: 500 })
  }
}
