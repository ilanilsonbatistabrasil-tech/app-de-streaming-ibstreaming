import { NextResponse } from 'next/server'
import { getPreapproval } from '@/lib/mercadopago/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const EXPECTED_TEST_APPLICATION_ID = '6398872019518057'
const EXPECTED_TEST_SELLER_ID = '3832028484'
const TRUSTED_CHECKOUT_HOSTS = [
  'mercadopago.com.br',
  'www.mercadopago.com.br',
  'sandbox.mercadopago.com.br',
]

/**
 * Consulta somente leitura da tentativa pendente do próprio usuário.
 * Não altera a assinatura, pagamentos, plano ou histórico de webhooks.
 */
export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Faça login para consultar sua assinatura.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const admin = createAdminClient()
    const { data: subscription, error: lookupError } = await admin
      .from('billing_subscriptions')
      .select('id,status,provider_preapproval_id,amount,currency,created_at')
      .eq('account_id', user.id)
      .eq('status', 'pending')
      .not('provider_preapproval_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      console.error('[IBStreaming billing diagnostic] Subscription lookup failed:', lookupError.code ?? 'unknown')
      return NextResponse.json(
        { error: 'Não foi possível consultar a tentativa de assinatura.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (!subscription?.provider_preapproval_id) {
      return NextResponse.json(
        { error: 'Não foi encontrada uma tentativa pendente com referência do Mercado Pago.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    let providerSubscription
    try {
      providerSubscription = await getPreapproval(subscription.provider_preapproval_id)
    } catch {
      console.error('[IBStreaming billing diagnostic] Mercado Pago lookup failed.')
      return NextResponse.json(
        { error: 'O Mercado Pago não permitiu consultar a assinatura. Verifique as credenciais e tente novamente.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const applicationId = providerSubscription.application_id == null
      ? null
      : String(providerSubscription.application_id)
    const sellerId = providerSubscription.collector_id == null
      ? null
      : String(providerSubscription.collector_id)

    let checkoutUrl: string | null = null
    if (providerSubscription.init_point) {
      try {
        const candidate = new URL(providerSubscription.init_point)
        if (candidate.protocol === 'https:' && TRUSTED_CHECKOUT_HOSTS.includes(candidate.hostname)) {
          checkoutUrl = candidate.toString()
        }
      } catch {
        checkoutUrl = null
      }
    }

    return NextResponse.json(
      {
        internal: {
          status: subscription.status,
          amount: subscription.amount,
          currency: subscription.currency,
          createdAt: subscription.created_at,
        },
        mercadoPago: {
          id: providerSubscription.id,
          status: providerSubscription.status,
          applicationId,
          sellerId,
          amount: providerSubscription.auto_recurring?.transaction_amount ?? null,
          currency: providerSubscription.auto_recurring?.currency_id ?? null,
          checkoutUrl: providerSubscription.status === 'pending' ? checkoutUrl : null,
        },
        expectedTestAccount: {
          applicationId: EXPECTED_TEST_APPLICATION_ID,
          sellerId: EXPECTED_TEST_SELLER_ID,
          applicationMatches: applicationId === EXPECTED_TEST_APPLICATION_ID,
          sellerMatches: sellerId === EXPECTED_TEST_SELLER_ID,
        },
        readOnly: true,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    console.error('[IBStreaming billing diagnostic] Unexpected diagnostic failure.')
    return NextResponse.json(
      { error: 'Não foi possível concluir o diagnóstico.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
