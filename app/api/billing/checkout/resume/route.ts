import { NextResponse } from 'next/server'
import {
  assertMercadoPagoPreapprovalIdentity,
  getPreapproval,
  validateMercadoPagoCredentials,
} from '@/lib/mercadopago/server'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function trustedCheckoutUrl(value: string): string {
  const url = new URL(value)
  const trustedHosts = [
    'mercadopago.com.br',
    'www.mercadopago.com.br',
    'sandbox.mercadopago.com.br',
    'mercadopago.com',
    'www.mercadopago.com',
  ]

  if (url.protocol !== 'https:' || !trustedHosts.includes(url.hostname) ||
      url.hostname.startsWith('sandbox.')) {
    throw new Error('Mercado Pago retornou um domínio de checkout não autorizado.')
  }

  return url.toString()
}

function sameAmount(value: number | string | null | undefined, expected: number): boolean {
  const amount = Number(value)
  return Number.isFinite(amount) && Math.round(amount * 100) === Math.round(expected * 100)
}

/**
 * Reabre apenas o link da assinatura pendente já registrada.
 * Nunca cria, cancela ou paga uma assinatura no Mercado Pago.
 */
export async function POST() {
  if (process.env.VERCEL_ENV !== 'production') {
    return NextResponse.json(
      { error: 'A retomada está habilitada somente em Produção.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Faça login para continuar.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const admin = createAdminClient()
    const { data: account, error: accountError } = await admin
      .from('accounts')
      .select('id,role,plan_id')
      .eq('id', user.id)
      .maybeSingle()

    if (accountError || !account) {
      return NextResponse.json(
        { error: 'Não foi possível validar a conta IBSTREAMING.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (account.role === 'admin') {
      return NextResponse.json(
        { error: 'A conta administrativa não precisa contratar o plano Premium.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (account.plan_id === IBSTREAMING_PREMIUM_PLAN.id) {
      return NextResponse.json(
        { error: 'Esta conta já possui o Premium ativo.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const { data: subscription, error: lookupError } = await admin
      .from('billing_subscriptions')
      .select('id,plan_id,status,amount,currency,payer_email,provider_preapproval_id')
      .eq('account_id', user.id)
      .in('status', ['pending', 'authorized', 'paused', 'past_due'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      return NextResponse.json(
        { error: 'Não foi possível consultar a tentativa de assinatura.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (!subscription) {
      return NextResponse.json(
        { error: 'Não existe assinatura pendente para retomar.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (subscription.plan_id !== IBSTREAMING_PREMIUM_PLAN.id ||
        !sameAmount(subscription.amount, IBSTREAMING_PREMIUM_PLAN.amount) ||
        subscription.currency !== IBSTREAMING_PREMIUM_PLAN.currency ||
        !subscription.provider_preapproval_id) {
      return NextResponse.json(
        { error: 'A tentativa registrada não corresponde ao plano Premium esperado. Nenhuma alteração foi feita.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const expectedIdentity = await validateMercadoPagoCredentials()
    const preapproval = await getPreapproval(subscription.provider_preapproval_id)

    assertMercadoPagoPreapprovalIdentity(preapproval, expectedIdentity)

    if (preapproval.id !== subscription.provider_preapproval_id ||
        preapproval.external_reference !== user.id ||
        !sameAmount(preapproval.auto_recurring?.transaction_amount, Number(subscription.amount)) ||
        preapproval.auto_recurring?.currency_id !== subscription.currency ||
        (preapproval.payer_email &&
          preapproval.payer_email.toLowerCase() !== subscription.payer_email.toLowerCase())) {
      return NextResponse.json(
        { error: 'O Mercado Pago retornou uma assinatura que não corresponde a esta conta. Nenhuma alteração foi feita.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const supportedStatuses = ['pending', 'authorized', 'paused', 'cancelled', 'rejected', 'expired']
    if (!supportedStatuses.includes(preapproval.status)) {
      return NextResponse.json(
        { error: 'O Mercado Pago retornou um status não reconhecido. Nenhuma alteração foi feita.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const now = new Date().toISOString()
    const { error: updateError } = await admin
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

    if (updateError) {
      return NextResponse.json(
        { error: 'Não foi possível sincronizar o status da tentativa.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (preapproval.status === 'pending') {
      const checkoutLink = preapproval.init_point
      if (!checkoutLink) {
        return NextResponse.json(
          { error: 'A assinatura continua pendente, mas o Mercado Pago não retornou um link de continuação.' },
          { status: 503, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      return NextResponse.json(
        { status: 'pending', checkoutUrl: trustedCheckoutUrl(checkoutLink), resumed: true },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (preapproval.status === 'cancelled' ||
        preapproval.status === 'rejected' ||
        preapproval.status === 'expired') {
      return NextResponse.json(
        { status: preapproval.status, canRetry: true, error: 'A tentativa anterior já foi encerrada no Mercado Pago. Agora você pode clicar novamente em Assinar Premium para iniciar uma nova tentativa.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (preapproval.status === 'authorized') {
      return NextResponse.json(
        { status: 'authorized', error: 'A assinatura está autorizada, mas o Premium só será liberado após a confirmação de um pagamento aprovado.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      { status: 'paused', error: 'A assinatura está pausada no Mercado Pago. Retome ou regularize essa assinatura antes de iniciar outra.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('[IBStreaming checkout resume] Failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json(
      { error: 'Não foi possível conferir a assinatura existente no Mercado Pago.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
