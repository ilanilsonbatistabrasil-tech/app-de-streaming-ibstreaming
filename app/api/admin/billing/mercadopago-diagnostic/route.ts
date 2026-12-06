import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getExpectedMercadoPagoIdentity,
  getPreapproval,
  validateMercadoPagoCredentials,
} from '@/lib/mercadopago/server'

// Diagnóstico temporário, somente leitura. Remover após localizar a assinatura.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PREAPPROVAL_ID = 'f245a554f91c4fa3aaefeccd53198c54'

export async function GET() {
  if (process.env.VERCEL_ENV !== 'preview') {
    return NextResponse.json({ error: 'Disponível somente no Preview.' }, { status: 404 })
  }

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Autenticação necessária.' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: account, error: accountError } = await admin
    .from('accounts')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (accountError || account?.role !== 'admin') {
    return NextResponse.json({ error: 'Acesso restrito à administração.' }, { status: 403 })
  }

  try {
    const expected = getExpectedMercadoPagoIdentity()
    const validated = await validateMercadoPagoCredentials()
    const preapproval = await getPreapproval(PREAPPROVAL_ID)

    const { data: local, error: localError } = await admin
      .from('billing_subscriptions')
      .select('id,status,amount,currency')
      .eq('provider_preapproval_id', PREAPPROVAL_ID)
      .maybeSingle()

    if (localError) {
      return NextResponse.json({ error: 'Consulta ao registro interno falhou.' }, { status: 503 })
    }

    const applicationId = String(preapproval.application_id ?? '')
    const collectorId = String(preapproval.collector_id ?? '')
    const amount = Number(preapproval.auto_recurring?.transaction_amount)
    const currency = preapproval.auto_recurring?.currency_id ?? null

    return NextResponse.json({
      lookup: 'found',
      provider: {
        idMatches: preapproval.id === PREAPPROVAL_ID,
        status: preapproval.status,
        applicationMatches: applicationId === expected.applicationId,
        collectorMatches: collectorId === expected.collectorId,
        amount,
        currency,
      },
      credentials: {
        applicationMatches: validated.applicationId === expected.applicationId,
        collectorMatches: validated.collectorId === expected.collectorId,
      },
      localRecord: local ? {
        found: true,
        status: local.status,
        amount: Number(local.amount),
        currency: local.currency,
        amountMatches: Number(local.amount) === amount,
        currencyMatches: local.currency === currency,
      } : { found: false },
      readOnly: true,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[IBStreaming MP diagnostic] Read-only lookup failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({
      lookup: 'failed',
      message: 'O Mercado Pago não confirmou a consulta. Verifique as credenciais e o ID no painel de desenvolvedores.',
      readOnly: true,
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
