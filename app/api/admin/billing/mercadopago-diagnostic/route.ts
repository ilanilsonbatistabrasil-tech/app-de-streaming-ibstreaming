import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Temporary, read-only Mercado Pago identity check.
 * Available only to authenticated IBSTREAMING admins in Vercel Preview.
 * Never returns credential values, payer email, or payment method data.
 */
export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview') {
    return NextResponse.json({ error: 'Disponível somente no Preview.' }, { status: 403 })
  }

  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Faça login como administrador.' }, { status: 401 })
    }

    const admin = createAdminClient()
    const { data: account } = await admin
      .from('accounts')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    if (account?.role !== 'admin') {
      return NextResponse.json({ error: 'Acesso restrito ao administrador.' }, { status: 403 })
    }

    const token = process.env.MP_ACCESS_TOKEN?.trim() ?? ''
    const expectedApplicationId = process.env.MP_EXPECTED_APPLICATION_ID?.trim() ?? ''
    const expectedCollectorId = process.env.MP_EXPECTED_COLLECTOR_ID?.trim() ?? ''
    const tokenMatch = token.match(/^(APP_USR|TEST)-([0-9]+)-/)

    let sellerHttpStatus: number | null = null
    let actualSellerId: string | null = null
    if (token) {
      const sellerResponse = await fetch('https://api.mercadopago.com/users/me', {
        method: 'GET',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      })
      sellerHttpStatus = sellerResponse.status
      const sellerPayload = await sellerResponse.json().catch(() => null) as { id?: string | number } | null
      actualSellerId = sellerPayload?.id == null ? null : String(sellerPayload.id)
    }

    const { data: subscription } = await admin
      .from('billing_subscriptions')
      .select('id,provider_preapproval_id,status,amount,currency')
      .not('provider_preapproval_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let preapprovalHttpStatus: number | null = null
    let preapproval: {
      application_id?: string | number
      collector_id?: string | number
      status?: string
      auto_recurring?: { transaction_amount?: string | number; currency_id?: string }
    } | null = null

    if (token && subscription?.provider_preapproval_id) {
      const response = await fetch(
        `https://api.mercadopago.com/preapproval/${encodeURIComponent(subscription.provider_preapproval_id)}`,
        {
          method: 'GET',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        },
      )
      preapprovalHttpStatus = response.status
      preapproval = await response.json().catch(() => null)
    }

    const actualApplicationId = preapproval?.application_id == null
      ? null
      : String(preapproval.application_id)
    const actualCollectorId = preapproval?.collector_id == null
      ? null
      : String(preapproval.collector_id)

    return NextResponse.json({
      environment: 'preview',
      tokenConfigured: Boolean(token),
      tokenType: tokenMatch?.[1] ?? null,
      tokenClientIdSegment: tokenMatch?.[2] ?? null,
      expectedApplicationIdConfigured: Boolean(expectedApplicationId),
      tokenClientIdMatchesConfiguredApplication: Boolean(
        tokenMatch && expectedApplicationId && tokenMatch[2] === expectedApplicationId,
      ),
      expectedCollectorIdConfigured: Boolean(expectedCollectorId),
      sellerHttpStatus,
      sellerIdMatchesConfiguredCollector: Boolean(
        actualSellerId && expectedCollectorId && actualSellerId === expectedCollectorId,
      ),
      preapprovalHttpStatus,
      preapprovalStatus: preapproval?.status ?? null,
      preapprovalApplicationId: actualApplicationId,
      preapprovalApplicationMatchesConfigured: Boolean(
        actualApplicationId && expectedApplicationId && actualApplicationId === expectedApplicationId,
      ),
      preapprovalCollectorId: actualCollectorId,
      preapprovalCollectorMatchesConfigured: Boolean(
        actualCollectorId && expectedCollectorId && actualCollectorId === expectedCollectorId,
      ),
      preapprovalAmount: preapproval?.auto_recurring?.transaction_amount ?? null,
      preapprovalCurrency: preapproval?.auto_recurring?.currency_id ?? null,
      localSubscriptionStatus: subscription?.status ?? null,
      localSubscriptionAmount: subscription?.amount ?? null,
      localSubscriptionCurrency: subscription?.currency ?? null,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[IBStreaming MP diagnostic] Read-only check failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Não foi possível concluir a checagem.' }, { status: 500 })
  }
}
