import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  isAuthorizedCronRequest,
  reconcileAccountEntitlement,
} from '@/lib/billing/entitlements'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Vercel Cron endpoint. Configure CRON_SECRET in the production environment
 * and schedule this route only after the billing migrations are reconciled.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const { data: accounts, error } = await admin
      .from('accounts')
      .select('id')
      .neq('role', 'admin')

    if (error) {
      console.error('[IBStreaming entitlement cron] Account lookup failed:', error.code)
      return NextResponse.json({ error: 'Não foi possível consultar as contas.' }, { status: 500 })
    }

    let premiumActive = 0
    let premiumExpired = 0
    let failed = 0

    for (const account of accounts ?? []) {
      try {
        const active = await reconcileAccountEntitlement(admin, account.id)
        if (active) premiumActive += 1
        else premiumExpired += 1
      } catch (error) {
        failed += 1
        console.error(
          '[IBStreaming entitlement cron] Reconciliation failed:',
          error instanceof Error ? error.message : 'unknown',
        )
      }
    }

    return NextResponse.json({
      processed: (accounts ?? []).length,
      premiumActive,
      premiumExpired,
      failed,
    }, { status: failed ? 207 : 200 })
  } catch (error) {
    console.error(
      '[IBStreaming entitlement cron] Failed:',
      error instanceof Error ? error.message : 'unknown',
    )
    return NextResponse.json({ error: 'Falha ao reconciliar assinaturas.' }, { status: 500 })
  }
}
