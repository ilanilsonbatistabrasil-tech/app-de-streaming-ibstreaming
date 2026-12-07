export const IBSTREAMING_PREMIUM_PLAN = Object.freeze({
  id: 'premium',
  name: 'IBSTREAMING Premium',
  amount: 37.99,
  currency: 'BRL',
  interval: 1,
  intervalUnit: 'months',
  screens: 3,
  quality: '4K',
  ads: false,
})

export function formatPremiumPrice(locale = 'pt-BR') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: IBSTREAMING_PREMIUM_PLAN.currency,
  }).format(IBSTREAMING_PREMIUM_PLAN.amount)
}
