'use client'

import useSWR from 'swr'
import { RefreshCw, ShieldCheck, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type Account = {
  id: string
  name: string
  role: string
  plan_id: string
  created_at: string
}

type Plan = {
  id: string
  name: string
  price: number
  screens: number
  ads: boolean
  quality: string
}

const supabase = createClient()

function money(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

export function AdminUsers() {
  const { data: accounts = [], error, isLoading, mutate } = useSWR<Account[]>('admin-user-accounts', async () => {
    const { data, error } = await supabase
      .from('accounts')
      .select('id,name,role,plan_id,created_at')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  })

  const { data: plans = [] } = useSWR<Plan[]>('admin-single-plan', async () => {
    const { data, error } = await supabase
      .from('plans')
      .select('id,name,price,screens,ads,quality')
      .order('price')
    if (error) throw error
    return data ?? []
  })

  const premium = plans.find((plan) => plan.id === 'premium')

  return (
    <section className="mb-8 rounded-2xl border border-white/[.08] bg-[#111416] p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#e6b85c]/10 text-[#e6b85c]"><Users size={19} /></span>
          <div>
            <h2 className="font-semibold text-white">Usuários e plano Premium</h2>
            <p className="mt-1 text-xs text-white/45">Contas cadastradas e plano único do IBSTREAMING.</p>
          </div>
        </div>
        <button type="button" onClick={() => mutate()} title="Atualizar usuários" className="grid size-9 place-items-center rounded-lg border border-white/10 text-white/60 hover:bg-white/[.06]"><RefreshCw size={15} /></button>
      </div>

      {premium && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6b85c]/20 bg-[#e6b85c]/[.06] p-4">
          <div>
            <p className="text-sm font-semibold text-[#f0ce82]">{premium.name}</p>
            <p className="mt-1 text-xs text-white/50">{premium.quality} · {premium.screens} telas simultâneas · {premium.ads ? 'Com anúncios' : 'Sem anúncios'}</p>
          </div>
          <p className="text-xl font-semibold tabular-nums text-white">{money(Number(premium.price))}<span className="text-xs font-normal text-white/45"> / mês</span></p>
        </div>
      )}

      {isLoading && <p className="text-xs text-white/45">Carregando contas…</p>}
      {error && <p role="alert" className="text-xs text-red-300">Não foi possível carregar os usuários. Verifique as permissões administrativas no Supabase.</p>}

      {!isLoading && !error && (
        <>
          <div className="mb-3 flex items-center gap-2 text-xs text-white/50"><ShieldCheck size={14} className="text-[#e6b85c]" />{accounts.length} {accounts.length === 1 ? 'conta cadastrada' : 'contas cadastradas'}</div>
          <div className="space-y-2">
            {accounts.map((account) => (
              <div key={account.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-white/[.06] bg-[#0c0f10] px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white/85">{account.name}</p>
                  <p className="mt-1 text-[10px] text-white/35">Cadastro: {new Date(account.created_at).toLocaleDateString('pt-BR')}</p>
                </div>
                <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-white/60">{account.role === 'admin' ? 'Administrador' : 'Usuário'}</span>
                <span className="rounded-full border border-[#e6b85c]/20 bg-[#e6b85c]/[.06] px-2.5 py-1 text-[10px] text-[#e6c981]">{account.plan_id === 'premium' ? 'Premium' : account.plan_id}</span>
              </div>
            ))}
            {!accounts.length && <p className="py-6 text-center text-xs text-white/40">Nenhuma conta cadastrada.</p>}
          </div>
          <p className="mt-4 text-[10px] leading-5 text-white/35">Por segurança, esta tela é somente de consulta. Alterações de função administrativa e cobranças não são feitas por aqui.</p>
        </>
      )}
    </section>
  )
}
