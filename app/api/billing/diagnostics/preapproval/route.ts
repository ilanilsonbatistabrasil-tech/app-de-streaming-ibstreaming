import { NextRequest, NextResponse } from 'next/server'
import { getPreapproval, searchPreapprovalsByPayerEmail } from '@/lib/mercadopago/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Application configured by the user for this Mercado Pago test integration.
const EXPECTED_TEST_APPLICATION_ID = '3266420257552160'
const EXPECTED_TEST_SELLER_ID = '3832028484'
const EXPECTED_TEST_BUYER_ID = '3832028456'

/**
 * Read-only diagnostic for the signed-in owner of a billing attempt.
 * Never returns credentials or payer email and never mutates billing data.
 */
export async function GET(request: NextRequest) {
  const { data: { user }, error: authError } = await (await createClient()).auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Faça login para consultar sua assinatura.' }, { status: 401 })
  }

  const preapprovalId = request.nextUrl.searchParams.get('id')?.trim()
  if (!preapprovalId || !/^[A-Za-z0-9_-]{1,100}$/.test(preapprovalId)) {
    return NextResponse.json({ error: 'Informe um identificador de assinatura válido.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: subscription, error: lookupError } = await admin
    .from('billing_subscriptions')
    .select('id,account_id,provider_preapproval_id,status,amount,currency,payer_email')
    .eq('account_id', user.id)
    .eq('provider_preapproval_id', preapprovalId)
    .maybeSingle()

  if (lookupError) {
    return NextResponse.json({ error: 'Não foi possível localizar a tentativa de assinatura.' }, { status: 503 })
  }
  if (!subscription) {
    return NextResponse.json({ error: 'Assinatura não encontrada para esta conta.' }, { status: 404 })
  }

  try {
    const provider = await getPreapproval(preapprovalId)
    const emailSearch = subscription.payer_email
      ? await searchPreapprovalsByPayerEmail(subscription.payer_email)
      : { results: [] }
    const emailSearchMatch = (emailSearch.results ?? []).find((item) => item.id === preapprovalId)

    // Verify token ownership separately from the application recorded on the preapproval.
    // Mercado Pago's /users/me identifies the seller account, not the application ID.
    const accessToken = process.env.MP_ACCESS_TOKEN
    let credentialIdentity: {
      verified: boolean
      accountMatchesCollector: boolean | null
      matchesExpectedTestSeller: boolean | null
      siteId: string | null
      identityHttpStatus: number | null,
      tokenClientId: string | null
    } = {
      verified: false,
      accountMatchesCollector: null,
      matchesExpectedTestSeller: null,
      siteId: null,
      identityHttpStatus: null,
      tokenClientId: null,
    }

    // Mercado Pago token formats may expose the non-secret Client ID segment.
    // Return only that identifier, never the Access Token or its secret suffix.
    const tokenIdentityMatch = accessToken?.match(/^(APP_USR|TEST)-([0-9]+)-/)
    const tokenClientId = tokenIdentityMatch?.[2] ?? null
    credentialIdentity.tokenClientId = tokenClientId

    if (accessToken) {
      const identityResponse = await fetch('https://api.mercadopago.com/users/me', {
        method: 'GET',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      })
      credentialIdentity.identityHttpStatus = identityResponse.status

      if (identityResponse.ok) {
        const identity = await identityResponse.json() as { id?: number | string; site_id?: string }
        const tokenAccountId = identity.id == null ? null : String(identity.id)
        credentialIdentity = {
          verified: tokenAccountId !== null,
          accountMatchesCollector: tokenAccountId !== null && String(provider.collector_id ?? '') === tokenAccountId,
          matchesExpectedTestSeller: tokenAccountId !== null && tokenAccountId === EXPECTED_TEST_SELLER_ID,
          siteId: typeof identity.site_id === 'string' ? identity.site_id : null,
          identityHttpStatus: identityResponse.status,
          tokenClientId,
        }
      }
    }

    const payerId = (provider as typeof provider & { payer_id?: number | string }).payer_id
    const observedApplicationId = provider.application_id == null ? null : String(provider.application_id)

    return NextResponse.json({
      readOnly: true,
      expected: {
        applicationId: EXPECTED_TEST_APPLICATION_ID,
        sellerId: EXPECTED_TEST_SELLER_ID,
        buyerId: EXPECTED_TEST_BUYER_ID,
      },
      local: {
        status: subscription.status,
        amount: subscription.amount,
        currency: subscription.currency,
      },
      mercadoPago: {
        id: provider.id,
        status: provider.status,
        checkoutAvailable: Boolean(provider.init_point || provider.sandbox_init_point),
        // Only expose the checkout URL to the authenticated owner of this attempt.
        checkoutUrl: provider.init_point ?? provider.sandbox_init_point ?? null,
        applicationId: observedApplicationId,
        applicationMatchesExpected: observedApplicationId === EXPECTED_TEST_APPLICATION_ID,
        collectorId: provider.collector_id ?? null,
        payerId: payerId == null ? null : String(payerId),
        payerMatchesExpectedTestBuyer: payerId == null ? null : String(payerId) === EXPECTED_TEST_BUYER_ID,
        payerEmailSearchFoundThisPreapproval: Boolean(emailSearchMatch),
        payerEmailSearchPayerId: emailSearchMatch?.payer_id == null ? null : String(emailSearchMatch.payer_id),
        payerEmailSearchStatus: emailSearchMatch?.status ?? null,
        externalReferenceMatchesAccount: provider.external_reference === user.id,
        amount: provider.auto_recurring?.transaction_amount ?? null,
        currency: provider.auto_recurring?.currency_id ?? null,
      },
      credentialIdentity,
      interpretation: {
        applicationIdSource: 'Mercado Pago GET /preapproval/{id}',
        sellerIdentitySource: 'Mercado Pago GET /users/me',
        note: 'A identidade do vendedor não comprova, sozinha, a identidade da aplicação. A comparação da aplicação é feita com o application_id retornado pelo Mercado Pago para esta assinatura.',
      },
    })
  } catch (error) {
    console.error('[IBStreaming billing diagnostic] Provider lookup failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({
      error: 'Não foi possível consultar a assinatura no Mercado Pago. Verifique a configuração da credencial do Preview.',
    }, { status: 502 })
  }
}
