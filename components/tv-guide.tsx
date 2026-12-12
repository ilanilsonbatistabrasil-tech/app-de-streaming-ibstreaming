'use client'

import { useMemo, useState } from 'react'
import { Radio, Tv, ChevronDown, Search, Play, Signal } from 'lucide-react'

type Channel = { id: string; name: string; kids: boolean; stream_url: string | null; stream_urls?: string[]; categories: string[]; logo_url: string | null; metadata_status: string; category_basis: string; quality?: string }
const categoryLabels: Record<string, string> = {
  general: 'Seleção Especial',
  entertainment: 'Universo do Entretenimento',
  movies: 'Cinemax · Grandes Histórias',
  kids: 'Mundo Kids',
  series: 'Séries em Destaque',
  sports: 'Arena Esportiva',
  news: 'Central de Notícias',
  documentary: 'Conhecimento & Descobertas',
  music: 'Palco Musical',
  religious: 'Fé & Inspiração',
  legislative: 'Cidadania & Institucional',
  lifestyle: 'Lifestyle & Bem-Estar',
  education: 'Aprender & Evoluir',
  weather: 'Clima & Previsão',
  business: 'Negócios & Economia',
  comedy: 'Humor & Diversão',
  cooking: 'Sabores & Gastronomia',
  animation: 'Animação & Anime',
  family: 'Programação para a Família',
  classic: 'Clássicos Atemporais',
  culture: 'Cultura & Artes',
  outdoor: 'Aventura ao Ar Livre',
  auto: 'Mundo Automotivo',
  science: 'Ciência & Tecnologia',
  travel: 'Viagens & Destinos',
  shop: 'Vitrine & Compras',
  public: 'Serviços & Utilidade Pública',
  other: 'Outros Destaques',
}
const qualityOrder = ['4K', 'HD', 'SD', 'UHF', 'Não identificado']

function qualityFromName(name: string): string {
  if (/(UHD|4K|8K|2160P)/i.test(name)) return '4K'
  if (/(FHD|FULL\s*HD|\bHD\b|1080P|720P)/i.test(name)) return 'HD'
  if (/(\bSD\b|480P|576P)/i.test(name)) return 'SD'
  if (/\bUHF\b/i.test(name)) return 'UHF'
  return 'Não identificado'
}
function baseName(name: string): string {
  return name.normalize('NFKC').toLocaleUpperCase('pt-BR')
    .replace(/\s*[([]?\s*(SD|HD|FHD|FULL\s*HD|UHD|4K|8K|UHF|\d{3,4}P)\s*[)\]]?\s*$/i, '')
    .replace(/\s+/g, ' ').trim()
}
function ChannelLogo({ channel }: { channel: Channel }) {
  const [failed, setFailed] = useState(false)
  if (!channel.logo_url || failed) return <Tv size={18} />
  return <img src={channel.logo_url} alt={`Logo ${channel.name}`} loading="lazy" className="size-full object-contain bg-white p-1" onError={() => setFailed(true)} />
}

export function TvGuide({ channels, onPlayChannel, selectedChannel, playerContent }: {
  channels: Channel[]
  onPlayChannel: (channel: Channel) => void
  selectedChannel: Channel | null
  playerContent: React.ReactNode
}) {
  const [expandedCategory, setExpandedCategory] = useState('')
  const [search, setSearch] = useState('')
  const grouped = useMemo(() => {
    const categoryMap = new Map<string, Map<string, Channel[]>>()
    channels.forEach((channel) => {
      const categories = channel.categories?.length ? [...new Set(channel.categories)] : ['other']
      const base = baseName(channel.name) || channel.name
      categories.forEach((category) => {
        if (!categoryMap.has(category)) categoryMap.set(category, new Map())
        const group = categoryMap.get(category)!
        group.set(base, [...(group.get(base) ?? []), channel])
      })
    })
    return [...categoryMap.entries()].map(([category, groups]) => ({
      category,
      groups: [...groups.entries()].map(([name, rows]) => {
        const byQuality = new Map<string, Channel[]>()
        rows.forEach((row) => {
          const quality = qualityFromName(row.name)
          byQuality.set(quality, [...(byQuality.get(quality) ?? []), row])
        })
        const variants = [...byQuality.entries()].map(([quality, candidates]) => {
          const sorted = [...candidates].sort((a, b) => Number(b.stream_url?.startsWith('https://')) - Number(a.stream_url?.startsWith('https://')) || Number(Boolean(b.logo_url)) - Number(Boolean(a.logo_url)))
          const primary = sorted[0]
          return { ...primary, name, quality, stream_urls: [...new Set(sorted.flatMap((item) => [item.stream_url, ...(item.stream_urls ?? [])]).filter((url): url is string => Boolean(url)))] }
        }).sort((a, b) => qualityOrder.indexOf(a.quality) - qualityOrder.indexOf(b.quality))
        return { name, variants, count: rows.length }
      }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    })).sort((a, b) => (a.category === 'other' ? 1 : b.category === 'other' ? -1 : (categoryLabels[a.category] ?? a.category).localeCompare(categoryLabels[b.category] ?? b.category, 'pt-BR')))
  }, [channels])
  const filtered = grouped.map((group) => ({ ...group, groups: group.groups.filter((item) => !search || item.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))) })).filter((group) => group.groups.length)
  const activeName = selectedChannel ? baseName(selectedChannel.name) : ''

  return (
    <section className="mx-auto max-w-[1600px] px-3 pb-12 pt-5 sm:px-5 lg:px-8">
      <div className="mb-4 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#e6b85c]/10 text-[#e6b85c]"><Radio size={18} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#e6b85c]">IBSTREAMING · AO VIVO</p><h1 className="text-xl font-semibold text-white">Canais ao vivo</h1></div><span className="ml-auto text-xs text-white/40">{channels.length.toLocaleString('pt-BR')} fontes cadastradas</span></div>
      <div className="grid min-h-[70vh] grid-cols-1 gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          <div className="border-b border-white/[.08] p-3"><label className="flex items-center gap-2 rounded-lg border border-white/[.08] bg-[#080b0d] px-3 py-2"><Search size={14} className="text-white/35" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar canal..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" /></label><p className="mt-3 text-[10px] font-semibold uppercase tracking-[.15em] text-white/35">Explore por universo</p></div>
          <div className="max-h-[72vh] overflow-y-auto p-2">
            {filtered.map((group) => {
              const open = expandedCategory === group.category
              const total = group.groups.length
              return <div key={group.category} className="mb-1">
                <button type="button" onClick={() => setExpandedCategory(open ? '' : group.category)} aria-expanded={open} className={`flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left transition ${open ? 'bg-[#e6b85c]/10 text-[#f0ca76]' : 'text-white/75 hover:bg-white/[.05]'}`}><ChevronDown size={14} className={open ? '' : '-rotate-90'} /><span className="min-w-0 flex-1 truncate text-[12px] font-semibold tracking-[.01em]">{categoryLabels[group.category] ?? (group.category === 'other' ? 'Outros' : group.category)}</span><span className="text-[10px] text-white/35">{total}</span></button>
                {open && <div className="ml-3 border-l border-white/[.08] pl-2">
                  {group.groups.map((item) => <div key={item.name} className="py-1">
                    <div className="flex items-center gap-2 px-2 py-2"><span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-md bg-[#22282a] text-[#e6b85c]"><ChannelLogo channel={item.variants[0]} /></span><span className="min-w-0 flex-1 truncate text-[11px] font-medium text-white/80">{item.name}</span><span className="text-[9px] text-white/30">{item.variants.length > 1 ? `${item.variants.length} versões` : ''}</span></div>
                    <div className="flex flex-wrap gap-1.5 pb-2 pl-11">{item.variants.map((variant) => <button key={variant.id} type="button" onClick={() => onPlayChannel(variant)} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[10px] transition ${selectedChannel?.id === variant.id || (activeName === item.name && selectedChannel?.quality === variant.quality) ? 'border-[#e6b85c]/45 bg-[#e6b85c]/15 text-[#f0ca76]' : 'border-white/[.08] bg-[#171c1e] text-white/55 hover:border-white/20 hover:text-white'}`}><Play size={9} fill="currentColor" />{variant.quality}</button>)}</div>
                  </div>)}
                </div>}
              </div>
            })}
            {!filtered.length && <p className="px-3 py-8 text-center text-xs text-white/40">Nenhum canal encontrado.</p>}
          </div>
        </aside>
        <main className="min-w-0 overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          {selectedChannel && playerContent ? <div><div className="flex items-center gap-2 border-b border-white/[.08] px-4 py-3"><Signal size={14} className="text-[#e6b85c]" /><div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{baseName(selectedChannel.name)}</p><p className="text-[10px] text-white/40">Versão {selectedChannel.quality ?? qualityFromName(selectedChannel.name)} · transmissão ao vivo</p></div></div>{playerContent}</div> : <div className="grid min-h-[60vh] place-items-center px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[.04] text-white/30"><Tv size={25} /></span><h2 className="mt-4 text-sm font-semibold text-white/70">Escolha um canal para assistir</h2><p className="mt-2 max-w-sm text-xs leading-5 text-white/35">Abra uma categoria à esquerda e selecione SD, HD, UHF ou 4K. O player ficará aberto enquanto você escolhe outro canal.</p></div></div>}
        </main>
      </div>
    </section>
  )
}
