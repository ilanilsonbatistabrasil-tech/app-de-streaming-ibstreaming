'use client'

import { useState } from 'react'
import { ArrowUpRight, Check, ShieldCheck, Sparkles } from 'lucide-react'
import { formatPremiumPrice, IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'

const allowedCheckoutHosts = [
  'mercadopago.com.br',
  'www.mercadopago.com.br',
  'sandbox.mercadopago.com.br',
  'mercadopago.com',
  'www.mercadopago.com',
]

function isTrustedCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && allowedCheckoutHosts.includes(url.hostname)
  } catch {
    return false
  }
}

export function PremiumSubscriptionCard({ active = false }: { active?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function startCheckout() {
    setBusy(true)
    setMessage('')

    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      })
      let payload = await response.json().catch(() => ({}))

      if (!response.ok && response.status === 409 &&
          payload.error === 'Já existe uma tentativa de assinatura em andamento.') {
        const resumeResponse = await fetch('/api/billing/checkout/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
        })
        payload = await resumeResponse.json().catch(() => ({}))

        if (!resumeResponse.ok) {
          setMessage(typeof payload.error === 'string'
            ? payload.error
            : 'Não foi possível retomar a assinatura existente.')
          return
        }
      } else if (!response.ok) {
        setMessage(typeof payload.error === 'string'
          ? payload.error
          : 'Não foi possível iniciar a contratação. Tente novamente.')
        return
      }

      if (!isTrustedCheckoutUrl(payload.checkoutUrl)) {
        setMessage('O endereço de pagamento retornado não passou na validação de segurança.')
        return
      }

      window.location.assign(payload.checkoutUrl)
    } catch {
      setMessage('Falha de conexão ao iniciar o pagamento. Verifique sua internet e tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="premium-plan-title" className="mx-auto max-w-[1600px] px-5 pb-7 pt-7 sm:px-8 lg:px-12">
      <div className="relative overflow-hidden rounded-2xl border border-[#e6b85c]/25 bg-gradient-to-br from-[#1c1a14] via-[#111416] to-[#101315] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-24 size-64 rounded-full bg-[#e6b85c]/[.08] blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em] text-[#e6b85c]">
              <Sparkles size={14} />Experiência Premium
            </p>
            <h2 id="premium-plan-title" className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {IBSTREAMING_PREMIUM_PLAN.name}
            </h2>
            <p className="mt-2 text-sm leading-6 text-white/60">
              Mais qualidade e liberdade para aproveitar seu entretenimento.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/75">
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-[#e6b85c]" />Até {IBSTREAMING_PREMIUM_PLAN.screens} telas simultâneas</span>
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-[#e6b85c]" />Qualidade {IBSTREAMING_PREMIUM_PLAN.quality}</span>
              <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-[#e6b85c]" />Sem anúncios</span>
            </div>
          </div>
          <div className="relative flex w-full flex-col gap-3 lg:w-auto lg:min-w-[245px]">
            <div>
              <span className="text-3xl font-semibold text-white">{formatPremiumPrice()}</span>
              <span className="ml-1 text-xs text-white/45">/ mês</span>
            </div>
            {active ? (
              <div className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#6da882]/30 bg-[#102017] px-5 text-sm font-semibold text-[#b8e0c1]">
                <ShieldCheck size={17} />Plano Premium ativo
              </div>
            ) : (
              <button
                type="button"
                onClick={startCheckout}
                disabled={busy}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#e6b85c] px-5 text-sm font-semibold text-[#16130b] transition hover:bg-[#f0ca76] disabled:cursor-wait disabled:opacity-60"
              >
                {busy ? 'Preparando checkout…' : 'Assinar Premium'}
                {!busy && <ArrowUpRight size={16} />}
              </button>
            )}
            <p className="text-center text-[10px] text-white/40">Pagamento processado com segurança pelo Mercado Pago.</p>
          </div>
        </div>
        {message && (
          <p role="alert" className="relative mt-4 rounded-lg border border-[#bb7459]/25 bg-[#231411] px-3 py-2.5 text-xs leading-5 text-[#f1bd9f]">
            {message}
          </p>
        )}
      </div>
    </section>
  )
}
