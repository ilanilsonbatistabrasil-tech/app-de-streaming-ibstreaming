import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import {
  assertMercadoPagoPreapprovalIdentity,
  createPremiumPreapproval,
  getPreapproval,
  validateMercadoPagoCredentials,
} from '@/lib/mercadopago/server'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function appBaseUrl() {
  const value = process.env.IBSTREAMING_APP_URL?.trim() || 'https://www.ibstreaming.com.br'
  const url = new URL(value)
  if (url.protocol !== 'https:' ||
      !['www.ibstreaming.com.br', 'ibstreaming.com.br'].includes(url.hostname)) {
    throw new Error('IBSTREAMING_APP_URL precisa apontar para o domínio oficial HTTPS do IBSTREAMING.')
  }
  return url.origin
}

function trustedCheckoutUrl(value: string): string {
  const url = new URL(value)
  const trustedHosts = [
    'mercadopago.com.br',
    'www.mercadopago.com.br',
    'sandbox.mercadopago.com.br',
    'mercadopago.com',
    'www.mercadopago.com',
  ]

  if (url.protocol !== 'https:' || !trustedHosts.includes(url.hostname)) {
    throw new Error('Mercado Pago retornou um domínio de checkout não autorizado.')
  }
  return url.toString()
}

function checkoutUrlForEnvironment(preapproval: { init_point?: string }): string {
  // A API de Assinaturas documenta init_point também para contas de teste.
  // O Preview só chega aqui após validar application_id e collector_id esperados.
  if (!preapproval.init_point) {
    throw new Error('Mercado Pago não retornou a URL de checkout.')
  }

  const checkoutUrl = trustedCheckoutUrl(preapproval.init_point)
  if (new URL(checkoutUrl).hostname.startsWith('sandbox.')) {
    throw new Error('Produção não pode utilizar a URL sandbox do Mercado Pago.')
  }

  return checkoutUrl
}

export async function POST() {
  try {
    if (process.env.VERCEL_ENV !== 'production') {
      return NextResponse.json({ error: 'Este fluxo está habilitado somente em Produção.' }, { status: 403 })
    }

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Faça login para continuar.' }, { status: 401 })
    }
    if (!user.email || !user.email_confirmed_at || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) {
      return NextResponse.json({ error: 'A conta precisa ter um e-mail válido confirmado.' }, { status: 400 })
    }

    const admin = createAdminClient()
    const { data: account, error: accountError } = await admin
      .from('accounts')
      .select('id,role,plan_id')
      .eq('id', user.id)
      .maybeSingle()

    if (accountError || !account) {
      const diagnosticId = randomUUID()
      console.error('[IBStreaming checkout] Account validation failed:', {
        diagnosticId,
        errorCode: accountError?.code ?? null,
        accountFound: Boolean(account),
      })
      return NextResponse.json({
        error: 'Não foi possível validar a conta IBSTREAMING.',
        diagnosticId,
      }, { status: 403 })
    }
    if (account.role === 'admin') {
      return NextResponse.json({ error: 'A conta administrativa não precisa contratar o plano Premium.' }, { status: 403 })
    }
    if (account.plan_id === IBSTREAMING_PREMIUM_PLAN.id) {
      return NextResponse.json({ error: 'Esta conta já possui o Premium ativo.' }, { status: 409 })
    }

    const { data: plan, error: planError } = await admin
      .from('plans')
      .select('id,price,screens,ads,quality')
      .eq('id', IBSTREAMING_PREMIUM_PLAN.id)
      .maybeSingle()

    if (planError || !plan ||
        Number(plan.price) !== IBSTREAMING_PREMIUM_PLAN.amount ||
        plan.screens !== IBSTREAMING_PREMIUM_PLAN.screens ||
        plan.ads !== IBSTREAMING_PREMIUM_PLAN.ads ||
        plan.quality !== IBSTREAMING_PREMIUM_PLAN.quality) {
      return NextResponse.json({ error: 'A configuração do plano Premium no banco não corresponde ao checkout.' }, { status: 503 })
    }

    const { data: existing, error: lookupError } = await admin
      .from('billing_subscriptions')
      .select('id,status,provider_preapproval_id,checkout_idempotency_key,plan_id,amount,currency,payer_email')
      .eq('account_id', user.id)
      .in('status', ['pending', 'authorized', 'paused', 'past_due'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      console.error('[IBStreaming checkout] Billing lookup failed:', lookupError.code ?? 'unknown')
      return NextResponse.json({ error: 'O serviço de assinatura ainda não está disponível.' }, { status: 503 })
    }
    if (existing) {
      if (existing.status === 'authorized') {
        return NextResponse.json({ error: 'Sua assinatura já está autorizada.' }, { status: 409 })
      }
      if (existing.status === 'past_due') {
        return NextResponse.json({ error: 'Sua assinatura precisa ser regularizada antes de iniciar outra contratação.' }, { status: 409 })
      }

      // Retoma a mesma assinatura pendente; nunca cria outra cobrança ao repetir o checkout.
      if (existing.status === 'pending' && !existing.provider_preapproval_id) {
        // A previous request may have timed out after Mercado Pago accepted it.
        // Reuse the exact persisted idempotency key so the provider returns the
        // same preapproval instead of creating a second subscription.
        if (!existing.checkout_idempotency_key) {
          return NextResponse.json({
            error: 'A tentativa pendente não possui chave de idempotência. Ela requer reconciliação antes de continuar.',
          }, { status: 409 })
        }

        const expectedIdentity = await validateMercadoPagoCredentials()
        const baseUrl = appBaseUrl()
        const preapproval = await createPremiumPreapproval({
          payerEmail: existing.payer_email,
          externalReference: user.id,
          backUrl: `${baseUrl}/?billing=return`,
          notificationUrl: new URL('/api/billing/webhook', baseUrl).toString(),
          idempotencyKey: existing.checkout_idempotency_key,
        })

        if (!preapproval.id) {
          throw new Error('Mercado Pago não retornou o identificador da assinatura pendente.')
        }

        const { error: referenceError } = await admin
          .from('billing_subscriptions')
          .update({
            provider_preapproval_id: preapproval.id,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id)

        if (referenceError) {
          throw new Error('Não foi possível registrar a referência da assinatura existente.')
        }

        assertMercadoPagoPreapprovalIdentity(preapproval, expectedIdentity)
        if (preapproval.external_reference !== user.id ||
            Number(preapproval.auto_recurring?.transaction_amount) !== IBSTREAMING_PREMIUM_PLAN.amount ||
            preapproval.auto_recurring?.currency_id !== IBSTREAMING_PREMIUM_PLAN.currency ||
            preapproval.payer_email?.toLowerCase() !== existing.payer_email.toLowerCase()) {
          throw new Error('A assinatura retomada não corresponde à conta ou ao plano solicitado.')
        }
        if (preapproval.status !== 'pending') {
          throw new Error('A tentativa foi localizada no Mercado Pago, mas não está pendente para checkout.')
        }

        const checkoutUrl = checkoutUrlForEnvironment(preapproval)
        const { error: syncError } = await admin
          .from('billing_subscriptions')
          .update({
            status: 'pending',
            next_payment_at: preapproval.next_payment_date ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id)

        if (syncError) throw new Error('Não foi possível sincronizar a tentativa pendente.')
        return NextResponse.json({
          checkoutUrl,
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
      }

      if (existing.status === 'pending' && existing.provider_preapproval_id) {
        const expectedIdentity = await validateMercadoPagoCredentials()
        const preapproval = await getPreapproval(existing.provider_preapproval_id)
        assertMercadoPagoPreapprovalIdentity(preapproval, expectedIdentity)

        const matchesExistingAttempt =
          preapproval.external_reference === user.id &&
          existing.plan_id === IBSTREAMING_PREMIUM_PLAN.id &&
          Number(existing.amount) === IBSTREAMING_PREMIUM_PLAN.amount &&
          existing.currency === IBSTREAMING_PREMIUM_PLAN.currency &&
          Number(preapproval.auto_recurring?.transaction_amount) === IBSTREAMING_PREMIUM_PLAN.amount &&
          preapproval.auto_recurring?.currency_id === IBSTREAMING_PREMIUM_PLAN.currency &&
          (!preapproval.payer_email ||
            preapproval.payer_email.toLowerCase() === String(existing.payer_email).toLowerCase())

        if (!matchesExistingAttempt) {
          return NextResponse.json({
            error: 'A tentativa pendente não corresponde à conta ou ao plano. Ela precisa ser reconciliada antes de continuar.',
          }, { status: 409 })
        }

        if (preapproval.status === 'pending') {
          const checkoutUrl = checkoutUrlForEnvironment(preapproval)
          return NextResponse.json({
            checkoutUrl,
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
        }

        if (preapproval.status === 'authorized') {
          await admin
            .from('billing_subscriptions')
            .update({ status: 'authorized', last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq('id', existing.id)
          return NextResponse.json({
            error: 'O Mercado Pago já autorizou esta assinatura. A confirmação do pagamento será verificada pelo webhook.',
          }, { status: 409 })
        }

        if (['cancelled', 'rejected', 'expired', 'paused'].includes(preapproval.status)) {
          const now = new Date().toISOString()
          const { error: statusError } = await admin
            .from('billing_subscriptions')
            .update({
              status: preapproval.status,
              next_payment_at: preapproval.next_payment_date ?? null,
              ...(preapproval.status === 'cancelled' ? { cancelled_at: now } : {}),
              last_verified_at: now,
              updated_at: now,
            })
            .eq('id', existing.id)

          if (statusError) throw new Error('Não foi possível sincronizar o encerramento da tentativa.')
          if (['cancelled', 'rejected', 'expired'].includes(preapproval.status)) {
            return NextResponse.json({
              error: 'A tentativa anterior foi encerrada no Mercado Pago. Você pode iniciar uma nova contratação.',
            }, { status: 409 })
          }
          return NextResponse.json({
            error: 'A assinatura está pausada no Mercado Pago e precisa ser regularizada antes de continuar.',
          }, { status: 409 })
        }
      }

      return NextResponse.json({
        error: 'Já existe uma tentativa de assinatura em andamento ou que precisa ser reconciliada.',
      }, { status: 409 })
    }

    const payerEmail = user.email

    // Valida aplicação e vendedor antes de persistir uma tentativa ou chamar POST /preapproval.
    const expectedIdentity = await validateMercadoPagoCredentials()
    const baseUrl = appBaseUrl()
    const notificationUrl = new URL('/api/billing/webhook', baseUrl)
    const idempotencyKey = randomUUID()

    const { data: pending, error: insertError } = await admin
      .from('billing_subscriptions')
      .insert({
        account_id: user.id,
        plan_id: IBSTREAMING_PREMIUM_PLAN.id,
        checkout_idempotency_key: idempotencyKey,
        payer_email: payerEmail,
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
      console.error('[IBStreaming checkout] Could not persist attempt:', insertError?.code ?? 'unknown')
      return NextResponse.json({ error: 'Não foi possível registrar a tentativa de assinatura.' }, { status: 503 })
    }

    const preapproval = await createPremiumPreapproval({
      payerEmail,
      externalReference: user.id,
      backUrl: `${baseUrl}/?billing=return`,
      notificationUrl: notificationUrl.toString(),
      idempotencyKey,
    })

    if (!preapproval.id) {
      throw new Error('Mercado Pago não retornou o identificador da assinatura criada.')
    }

    // Persist the provider ID immediately so a later validation failure does not
    // leave an untraceable external preapproval.
    const { error: referenceError } = await admin
      .from('billing_subscriptions')
      .update({
        provider_preapproval_id: preapproval.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', pending.id)

    if (referenceError) {
      throw new Error('A assinatura foi criada no provedor, mas sua referência não pôde ser registrada. Requer reconciliação manual.')
    }

    assertMercadoPagoPreapprovalIdentity(preapproval, expectedIdentity)

    const checkoutUrl = checkoutUrlForEnvironment(preapproval)
    if (preapproval.external_reference !== user.id ||
        Number(preapproval.auto_recurring?.transaction_amount) !== IBSTREAMING_PREMIUM_PLAN.amount ||
        preapproval.auto_recurring?.currency_id !== IBSTREAMING_PREMIUM_PLAN.currency) {
      throw new Error('A assinatura retornada não corresponde à conta ou ao plano solicitado.')
    }

    if (preapproval.status !== 'pending') {
      throw new Error('A assinatura foi criada, mas retornou um estado que não permite abrir o checkout. A referência foi preservada para reconciliação.')
    }

    const { error: updateError } = await admin
      .from('billing_subscriptions')
      .update({
        status: preapproval.status,
        next_payment_at: preapproval.next_payment_date ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', pending.id)

    if (updateError) throw new Error('Não foi possível sincronizar o estado da assinatura.')

    return NextResponse.json({
      checkoutUrl,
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
    console.error('[IBStreaming checkout] Failed:', error instanceof Error ? error.message : 'unknown')

    // Keep an ambiguous provider request pending with its original idempotency key.
    // The next checkout attempt safely retries the same preapproval instead of duplicating it.

    return NextResponse.json({ error: 'Não foi possível iniciar o checkout. Verifique a configuração e tente novamente.' }, { status: 503 })
  }
}
