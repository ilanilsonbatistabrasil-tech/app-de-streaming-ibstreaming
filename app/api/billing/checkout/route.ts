import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createPremiumPreapproval } from '@/lib/mercadopago/server'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const EXPECTED_TEST_APPLICATION_ID = '3266420257552160'

function appBaseUrl() {
  const value = process.env.IBSTREAMING_APP_URL
  if (!value) throw new Error('IBSTREAMING_APP_URL não está configurada.')
  const url = new URL(value)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('IBSTREAMING_APP_URL precisa usar HTTPS.')
  }
  return url.origin
}

export async function POST() {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Faça login para continuar.' }, { status: 401 })
    }
    if (!user.email || !user.email_confirmed_at || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) {
      return NextResponse.json({ error: 'A conta precisa ter um e-mail válido confirmado.' }, { status: 400 })
    }

    const admin = createAdminClient()
    const { data: existing, error: lookupError } = await admin
      .from('billing_subscriptions')
      .select('id,status,provider_preapproval_id')
      .eq('account_id', user.id)
      .in('status', ['pending', 'authorized', 'paused'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      console.error('[IBStreaming checkout] Billing lookup failed:', { code: lookupError.code ?? null, message: lookupError.message ?? 'unknown', details: lookupError.details ?? null, hint: lookupError.hint ?? null })
      return NextResponse.json({ error: 'A cobrança ainda não está pronta. A migração do banco precisa ser aplicada.' }, { status: 503 })
    }
    if (existing) {
      return NextResponse.json({
        error: existing.status === 'authorized'
          ? 'Sua assinatura já está autorizada.'
          : 'Já existe uma tentativa de assinatura em andamento. Aguarde a confirmação antes de tentar novamente.',
      }, { status: 409 })
    }

    // Preview must never mix a real IBSTREAMING login with a Mercado Pago test seller.
    // The Supabase user remains the account owner; only the payer identity sent to MP changes.
    const isPreview = process.env.VERCEL_ENV === 'preview'
    let mercadoPagoPayerEmail = user.email

    if (isPreview) {
      const configuredTestPayerEmail = process.env.MP_TEST_PAYER_EMAIL?.trim()
      if (!configuredTestPayerEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(configuredTestPayerEmail)) {
        return NextResponse.json({ error: 'O ambiente de testes ainda não está configurado. Defina o e-mail da conta compradora de teste do Mercado Pago.' }, { status: 503 })
      }

      const accessToken = process.env.MP_ACCESS_TOKEN ?? ''
      const tokenIdentityMatch = accessToken.match(/^(APP_USR|TEST)-([0-9]+)-/)
      if (!tokenIdentityMatch || tokenIdentityMatch[2] !== EXPECTED_TEST_APPLICATION_ID) {
        console.error('[IBStreaming checkout] Preview Mercado Pago application mismatch.')
        return NextResponse.json({ error: 'A integração de testes está vinculada a uma aplicação Mercado Pago diferente da esperada. O checkout foi bloqueado por segurança.' }, { status: 503 })
      }

      mercadoPagoPayerEmail = configuredTestPayerEmail
    }

    const baseUrl = appBaseUrl()
    const idempotencyKey = randomUUID()
    const { data: pending, error: insertError } = await admin
      .from('billing_subscriptions')
      .insert({
        account_id: user.id,
        plan_id: IBSTREAMING_PREMIUM_PLAN.id,
        checkout_idempotency_key: idempotencyKey,
        payer_email: mercadoPagoPayerEmail,
        status: 'pending',
        amount: IBSTREAMING_PREMIUM_PLAN.amount,
        currency: IBSTREAMING_PREMIUM_PLAN.currency,
      })
      .select('id')
      .single()

    if (insertError || !pending) {
      if (insertError?.code === '23505') {
        return NextResponse.json({ error: 'Já existe uma tentativa de assinatura em andamento.' }, { status: 409 })
      }
      console.error('[IBStreaming checkout] Could not persist attempt:', insertError?.code)
      return NextResponse.json({ error: 'Não foi possível iniciar a assinatura.' }, { status: 503 })
    }

    try {
      const preapproval = await createPremiumPreapproval({
        payerEmail: mercadoPagoPayerEmail,
        externalReference: user.id,
        backUrl: `${baseUrl}/?billing=return`,
        notificationUrl: `${baseUrl}/api/billing/webhook`,
        idempotencyKey,
      })

      if (!preapproval.id || !preapproval.init_point) {
        throw new Error('Mercado Pago não retornou um endereço de checkout válido.')
      }

      const checkoutUrl = new URL(preapproval.init_point)
      const trustedHosts = ['mercadopago.com.br', 'www.mercadopago.com.br', 'sandbox.mercadopago.com.br']
      if (checkoutUrl.protocol !== 'https:' || !trustedHosts.includes(checkoutUrl.hostname)) {
        throw new Error('Mercado Pago retornou um domínio de checkout não autorizado.')
      }

      const { error: updateError } = await admin
        .from('billing_subscriptions')
        .update({
          provider_preapproval_id: preapproval.id,
          status: preapproval.status === 'authorized' ? 'authorized' : 'pending',
          next_payment_at: preapproval.next_payment_date ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', pending.id)

      if (updateError) throw new Error('Não foi possível salvar a referência da assinatura.')

      return NextResponse.json({
        checkoutUrl: checkoutUrl.toString(),
        plan: {
          name: IBSTREAMING_PREMIUM_PLAN.name,
          amount: IBSTREAMING_PREMIUM_PLAN.amount,
          currency: IBSTREAMING_PREMIUM_PLAN.currency,
          interval: 'monthly',
          screens: IBSTREAMING_PREMIUM_PLAN.screens,
          quality: IBSTREAMING_PREMIUM_PLAN.quality,
          ads: IBSTREAMING_PREMIUM_PLAN.ads,
        },
      })
    } catch (error) {
      await admin
        .from('billing_subscriptions')
        .update({ status: 'rejected', updated_at: new Date().toISOString() })
        .eq('id', pending.id)
      throw error
    }
  } catch (error) {
    console.error('[IBStreaming checkout] Failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Não foi possível iniciar o checkout. Tente novamente mais tarde.' }, { status: 503 })
  }
}
