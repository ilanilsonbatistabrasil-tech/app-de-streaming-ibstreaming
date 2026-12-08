import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'

type AdminClient = ReturnType<typeof createAdminClient>

function addOneCalendarMonth(value: string): Date {
  const date = new Date(value)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + 1)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date
}

/**
 * Recalculate Premium exclusively from an approved payment's paid period.
 * Admin accounts are immutable here; cancellation stops renewal but does not
 * remove access before the already-paid period expires.
 */
export async function reconcileAccountEntitlement(
  admin: AdminClient,
  accountId: string,
): Promise<boolean> {
  const { data: account, error: accountError } = await admin
    .from('accounts')
    .select('role')
    .eq('id', accountId)
    .maybeSingle()

  if (accountError || !account) {
    throw new Error('Não foi possível localizar a conta para reconciliar o Premium.')
  }
  if (account.role === 'admin') return true

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from('billing_subscriptions')
    .select('id,current_period_start,current_period_end,next_payment_at')
    .eq('account_id', accountId)
    .eq('plan_id', IBSTREAMING_PREMIUM_PLAN.id)

  if (subscriptionsError) {
    throw new Error('Não foi possível consultar os períodos de assinatura.')
  }

  const subscriptionIds = (subscriptions ?? []).map((item) => item.id)
  let approvedPayments: Array<{ subscription_id: string; paid_at: string | null }> = []

  if (subscriptionIds.length) {
    const { data, error } = await admin
      .from('billing_payments')
      .select('subscription_id,paid_at')
      .eq('account_id', accountId)
      .eq('status', 'approved')
      .not('paid_at', 'is', null)
      .in('subscription_id', subscriptionIds)

    if (error) {
      throw new Error('Não foi possível verificar os pagamentos aprovados.')
    }
    approvedPayments = data ?? []
  }

  const now = Date.now()
  const hasPaidPeriod = (subscriptions ?? []).some((subscription) => {
    const payments = approvedPayments
      .filter((payment) => payment.subscription_id === subscription.id && payment.paid_at)
      .sort((a, b) => Date.parse(b.paid_at!) - Date.parse(a.paid_at!))
    const latestPayment = payments[0]
    if (!latestPayment?.paid_at) return false

    const paidAt = Date.parse(latestPayment.paid_at)
    const periodStart = subscription.current_period_start
      ? Date.parse(subscription.current_period_start)
      : paidAt
    if (!Number.isFinite(paidAt) || !Number.isFinite(periodStart) || paidAt < periodStart) return false

    const storedEnd = subscription.current_period_end ?? subscription.next_payment_at
    const storedEndMs = storedEnd ? Date.parse(storedEnd) : Number.NaN
    const periodEnd = Number.isFinite(storedEndMs) && storedEndMs > paidAt
      ? storedEndMs
      : addOneCalendarMonth(latestPayment.paid_at).getTime()

    return now >= paidAt && now < periodEnd
  })

  const { error: entitlementError } = await admin
    .from('accounts')
    .update({ plan_id: hasPaidPeriod ? IBSTREAMING_PREMIUM_PLAN.id : null })
    .eq('id', accountId)
    .neq('role', 'admin')

  if (entitlementError) {
    throw new Error('Não foi possível atualizar o acesso Premium da conta.')
  }

  return hasPaidPeriod
}

export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  const authorization = request.headers.get('authorization')
  if (!secret || !authorization?.startsWith('Bearer ')) return false

  const supplied = authorization.slice('Bearer '.length)
  const expectedBuffer = Buffer.from(secret)
  const suppliedBuffer = Buffer.from(supplied)
  return suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer)
}
