'use client'

import { useState } from 'react'
import { Download, Link2, ListVideo, LoaderCircle, ShieldCheck } from 'lucide-react'

export function PlaylistGenerator() {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  async function downloadPlaylist() {
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch('/api/playlist.m3u', { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error ?? 'Não foi possível gerar a playlist.')
      }
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = 'IBSTREAMING.m3u'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
      setNotice('Playlist IBSTREAMING gerada e baixada. Apenas fontes com URL cadastrada e direitos válidos para o Brasil foram incluídas.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Erro ao gerar a playlist.')
    } finally {
      setBusy(false)
    }
  }

  async function copyEndpoint() {
    await navigator.clipboard.writeText(window.location.origin + '/api/playlist.m3u')
    setNotice('Endereço copiado. Para uso externo, configure o token privado IB_PLAYLIST_TOKEN no ambiente Preview da Vercel e acrescente ?token=SEU_TOKEN ao endereço.')
  }

  return (
    <section className="mt-8 rounded-2xl border border-[#e6b85c]/20 bg-[#111416] p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-[#e6b85c]/10 text-[#e6b85c]">
          <ListVideo size={19} />
        </span>
        <div>
          <h2 className="font-semibold text-white">IBSTREAMING Playlist Generator</h2>
          <p className="mt-1 text-xs text-white/45">Gere sua playlist M3U a partir das fontes cadastradas no catálogo.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={downloadPlaylist} disabled={busy}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#e6b85c] px-4 text-sm font-semibold text-[#16130b] hover:bg-[#f0ca76] disabled:opacity-55">
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
          {busy ? 'Gerando…' : 'Gerar e baixar M3U'}
        </button>
        <button type="button" onClick={copyEndpoint}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-medium text-white/75 hover:bg-white/[.05]">
          <Link2 size={16} /> Copiar endereço da playlist
        </button>
      </div>
      {notice && <p role="status" className="mt-4 text-xs leading-5 text-[#e7c981]">{notice}</p>}
      <div className="mt-5 flex items-start gap-3 rounded-xl border border-white/[.07] bg-black/20 p-4">
        <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#e6b85c]" />
        <div className="text-[11px] leading-5 text-white/45">
          A playlist inclui filmes e séries somente quando existe uma URL de vídeo cadastrada em <code className="text-white/70">title_media</code> e direitos vigentes para BR em <code className="text-white/70">title_rights</code>. Canais entram quando têm endereço de transmissão cadastrado. O endereço externo exige token privado; não deixe a playlist pública sem proteção.
        </div>
      </div>
    </section>
  )
}
