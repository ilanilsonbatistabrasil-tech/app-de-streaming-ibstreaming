import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PREAPPROVAL_ID = '03c3f7fae3084bc08728252316a19751'
const EXPECTED_APPLICATION_ID = '6398872019518057'
const EXPECTED_COLLECTOR_ID = '3832028484'
const EXPECTED_PAYER_ID = '3830737573'
const EXPECTED_AMOUNT = 37.99
const EXPECTED_CURRENCY = 'BRL'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function page(message: string, status = 200) {
  const safeMessage = escapeHtml(message)
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IBSTREAMING — Encerrar tentativa antiga</title>
</head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;color:#171717">
<h1 style="font-size:24px">IBSTREAMING — tentativa antiga de teste</h1>
<p>${safeMessage}</p>
<form method="post">
<input type="hidden" name="confirmCancel" value="yes">
<button type="submit" style="background:#b42318;color:white;border:0;border-radius:8px;padding:12px 18px;font-size:16px;cursor:pointer">Cancelar tentativa antiga e liberar novo teste</button>
</form>
<p style="color:#666;font-size:13px;margin-top:24px">A ação se limita à assinatura de teste ${PREAPPROVAL_ID}. Nenhuma assinatura diferente será alterada.</p>
</body>
</html>`

  return new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    },
  })
}

export async function GET() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return page('Faça login no IBSTREAMING neste mesmo endereço do Preview e abra esta página novamente.', 401)
  }

  return page(`Você está conectado. Confirme abaixo para cancelar somente a assinatura de teste antiga, que está pendente e vinculada à sua conta (${user.id}). O cancelamento no Mercado Pago será confirmado antes de atualizar o registro local.`)
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return page('Solicitação bloqueada: a origem não corresponde a este Preview.', 403)
  }

  const form = await request.formData().catch(() => null)
  if (form?.get('confirmCancel') !== 'yes') {
    return page('Confirmação ausente. Nenhuma alteração foi realizada.', 400)
  }

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return page('Sua sessão não foi reconhecida. Entre novamente no IBSTREAMING e tente outra vez.', 401)
  }

  const admin = createAdminClient()
  const { data: subscription, error: lookupError } = await admin
    .from('billing_subscriptions')
    .select('id,account_id,provider_preapproval_id,status,amount,currency')
    .eq('account_id', user.id)
    .eq('provider', 'mercadopago')
    .eq('provider_preapproval_id', PREAPPROVAL_ID)
    .maybeSingle()

  if (lookupError || !subscription) {
    return page('Não foi possível localizar esta tentativa na sua conta. Nenhuma alteração foi realizada.', 404)
  }

  if (subscription.status === 'cancelled') {
    return page('Esta tentativa já está cancelada no cadastro local. Nenhuma nova alteração foi necessária.')
  }

  if (subscription.status !== 'pending' || Number(subscription.amount) !== EXPECTED_AMOUNT || subscription.currency !== EXPECTED_CURRENCY) {
    return page('Os dados locais não correspondem exatamente à tentativa pendente esperada. Nenhuma alteração foi realizada.', 409)
  }

  const accessToken = process.env.MP_ACCESS_TOKEN
  if (!accessToken) {
    return page('A credencial do Mercado Pago não está disponível no servidor do Preview. Nenhuma alteração foi realizada.', 503)
  }

  try {
    const providerResponse = await fetch(`https://api.mercadopago.com/preapproval/${PREAPPROVAL_ID}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    })
    const provider = await providerResponse.json().catch(() => null) as {
      id?: string
      status?: string
      application_id?: number | string
      collector_id?: number | string
      payer_id?: number | string
      external_reference?: string
      auto_recurring?: { transaction_amount?: number; currency_id?: string }
    } | null

    if (!providerResponse.ok || !provider) {
      return page('O Mercado Pago não confirmou a assinatura com a credencial atual. Nenhuma alteração foi realizada.', 502)
    }

    const exactMatch =
      provider.id === PREAPPROVAL_ID &&
      String(provider.application_id ?? '') === EXPECTED_APPLICATION_ID &&
      String(provider.collector_id ?? '') === EXPECTED_COLLECTOR_ID &&
      String(provider.payer_id ?? '') === EXPECTED_PAYER_ID &&
      provider.external_reference === user.id &&
      Number(provider.auto_recurring?.transaction_amount) === EXPECTED_AMOUNT &&
      provider.auto_recurring?.currency_id === EXPECTED_CURRENCY

    if (!exactMatch) {
      return page('Os dados retornados pelo Mercado Pago não correspondem à assinatura antiga identificada. Nenhuma alteração foi realizada.', 409)
    }

    const identityResponse = await fetch('https://api.mercadopago.com/users/me', {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    })
    const identity = await identityResponse.json().catch(() => null) as { id?: number | string } | null
    if (!identityResponse.ok || String(identity?.id ?? '') !== EXPECTED_COLLECTOR_ID) {
      return page('A credencial configurada não pertence ao vendedor desta assinatura antiga. Nenhuma alteração foi realizada.', 403)
    }

    if (provider.status === 'pending') {
      const cancelResponse = await fetch(`https://api.mercadopago.com/preapproval/${PREAPPROVAL_ID}`, {
        method: 'PUT',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      })
      const cancelPayload = await cancelResponse.json().catch(() => null) as {
        status?: string
        message?: string
        error?: string
        cause?: Array<{ code?: string | number; description?: string }>
      } | null
      const providerError = [
        cancelPayload?.message,
        cancelPayload?.error,
        ...(cancelPayload?.cause ?? []).map((item) => [item.code, item.description].filter(Boolean).join(': ')),
      ].filter(Boolean).join(' | ').slice(0, 500)

      if (!cancelResponse.ok || !['canceled', 'cancelled'].includes(cancelPayload?.status ?? '')) {
        console.error('[IBStreaming test cleanup] Mercado Pago cancel failed:', cancelResponse.status, providerError || 'no provider message')
        return page(`O Mercado Pago respondeu HTTP ${cancelResponse.status} ao cancelar. ${providerError || 'Não foi retornado um motivo específico.'} O registro local continua pendente e nenhuma alteração local foi feita.`, 502)
      }
    } else if (!['canceled', 'cancelled'].includes(provider.status ?? '')) {
      return page('A assinatura não está pendente nem cancelada no Mercado Pago. Por segurança, nenhuma alteração foi realizada.', 409)
    }

    const now = new Date().toISOString()
    const { data: updated, error: updateError } = await admin
      .from('billing_subscriptions')
      .update({ status: 'cancelled', cancelled_at: now, updated_at: now })
      .eq('id', subscription.id)
      .eq('account_id', user.id)
      .eq('status', 'pending')
      .select('id,status')
      .maybeSingle()

    if (updateError || !updated) {
      console.error('[IBStreaming test cleanup] Local subscription update failed:', updateError?.message ?? 'row not updated')
      return page('O Mercado Pago confirmou o cancelamento, mas o registro local ainda não foi atualizado. Não tente assinar novamente ainda; a sincronização local precisa ser concluída.', 500)
    }

    return page('Concluído: o Mercado Pago confirmou o cancelamento da assinatura antiga e o registro local foi marcado como cancelled. A tentativa de teste foi liberada. Nenhum outro cadastro foi alterado.')
  } catch (error) {
    console.error('[IBStreaming test cleanup] Unexpected failure:', error instanceof Error ? error.message : 'unknown')
    return page('Ocorreu uma falha durante a confirmação. Verifique o estado antes de tentar novamente; nenhuma nova assinatura deve ser criada enquanto isso.', 500)
  }
}
