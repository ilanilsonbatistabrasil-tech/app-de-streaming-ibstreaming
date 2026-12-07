import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  if (process.env.VERCEL_ENV !== 'production') {
    return NextResponse.json({ error: 'Reconciliação disponível somente em Produção.' }, { status: 404 })
  }

  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET não está configurado.' }, { status: 503 })
  }

  const authorization = request.headers.get('authorization')
  if (authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc('reconcile_all_mercadopago_entitlements')
    if (error) throw error

    return NextResponse.json(
      { reconciledAccounts: Number(data ?? 0) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('[IBStreaming billing reconciliation] Failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Não foi possível reconciliar os acessos Premium.' }, { status: 503 })
  }
}
