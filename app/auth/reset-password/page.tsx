'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { LockKeyhole, ArrowRight, Film } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const router = useRouter()
  const supabase = createClient()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    if (password.length < 8) {
      setMessage('A nova senha precisa ter pelo menos 8 caracteres.')
      return
    }
    if (password !== confirmation) {
      setMessage('As senhas não coincidem. Confira e tente novamente.')
      return
    }

    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        setMessage('Não foi possível atualizar a senha. Solicite um novo link de recuperação e tente novamente.')
        return
      }
      setSuccess(true)
      setMessage('Senha atualizada com sucesso. Você já pode entrar na sua conta.')
    } catch (error) {
      console.error('[IBStreaming auth] Falha ao redefinir senha:', error)
      setMessage('Ocorreu um problema de conexão. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080a0c] px-5 py-10 text-white">
      <section className="w-full max-w-md rounded-2xl border border-white/[.08] bg-[#0f1214] p-7 shadow-2xl sm:p-9">
        <a href="/" className="mb-8 inline-flex items-center gap-3" aria-label="IBSTREAMING início">
          <span className="grid size-10 place-items-center rounded-xl bg-[#e6b85c] text-[#16130b]"><Film size={20} /></span>
          <span className="text-lg font-semibold tracking-[.13em]">IB<span className="text-[#e6b85c]">STREAMING</span></span>
        </a>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.17em] text-[#e6b85c]">Segurança da conta</p>
        <h1 className="text-2xl font-semibold tracking-tight">{success ? 'Tudo certo!' : 'Crie uma nova senha'}</h1>
        <p className="mt-2 text-sm leading-6 text-white/55">
          {success ? 'Sua senha foi alterada. Volte ao login para continuar.' : 'Escolha uma senha segura com pelo menos 8 caracteres.'}
        </p>

        {!success && (
          <form onSubmit={submit} className="mt-7 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-sm text-white/75">
              Nova senha
              <span className="relative">
                <LockKeyhole size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
                <input className="field-dark pl-10" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Pelo menos 8 caracteres" />
              </span>
            </label>
            <label className="flex flex-col gap-2 text-sm text-white/75">
              Confirme a nova senha
              <span className="relative">
                <LockKeyhole size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
                <input className="field-dark pl-10" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Digite a senha novamente" />
              </span>
            </label>
            <button disabled={busy} className="mt-2 inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#e6b85c] px-4 text-sm font-semibold text-[#16130b] transition hover:bg-[#f0ca76] disabled:cursor-wait disabled:opacity-60">
              {busy ? 'Salvando…' : 'Atualizar senha'} {!busy && <ArrowRight size={16} />}
            </button>
          </form>
        )}

        {message && <p role="status" className="mt-5 rounded-lg border border-[#e6b85c]/25 bg-[#e6b85c]/[.08] px-3 py-2.5 text-sm leading-5 text-[#efd69c]">{message}</p>}
        {success && <button onClick={() => router.replace('/')} className="mt-6 h-11 w-full rounded-lg bg-[#e6b85c] px-4 text-sm font-semibold text-[#16130b] hover:bg-[#f0ca76]">Voltar ao IBSTREAMING</button>}
      </section>
    </main>
  )
}
