'use client'

import { useMemo, useState } from 'react'
import { Radio, Tv, Search, Play, Signal, Sparkles, Clapperboard, Trophy, Baby, Newspaper, Music, BookOpen, Church, GraduationCap, CloudSun, BriefcaseBusiness, Laugh, ChefHat, Palette, Car, Microscope, Plane, ShoppingBag, Landmark, Mountain, Heart, Users, type LucideIcon } from 'lucide-react'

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
const categoryIcons: Record<string, LucideIcon> = {
  general: Sparkles, entertainment: Users, movies: Clapperboard, kids: Baby,
  series: Tv, sports: Trophy, news: Newspaper, documentary: BookOpen,
  music: Music, religious: Church, legislative: Landmark, lifestyle: Heart,
  education: GraduationCap, weather: CloudSun, business: BriefcaseBusiness,
  comedy: Laugh, cooking: ChefHat, animation: Sparkles, family: Users,
  classic: Clapperboard, culture: Palette, outdoor: Mountain, auto: Car,
  science: Microscope, travel: Plane, shop: ShoppingBag, public: Landmark, other: Sparkles,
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
  const [activeCategory, setActiveCategory] = useState('')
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
  const selectedCategory = grouped.some((group) => group.category === activeCategory) ? activeCategory : grouped[0]?.category ?? ''
  const activeGroup = grouped.find((group) => group.category === selectedCategory)
  const visibleChannels = (activeGroup?.groups ?? []).filter((item) => !search || item.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
  const activeName = selectedChannel ? baseName(selectedChannel.name) : ''

  return (
    <section className="mx-auto max-w-[1600px] px-3 pb-12 pt-5 sm:px-5 lg:px-8">
      <div className="mb-4 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#e6b85c]/10 text-[#e6b85c]"><Radio size={18} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#e6b85c]">IBSTREAMING · AO VIVO</p><h1 className="text-xl font-semibold text-white">Canais ao vivo</h1></div><span className="ml-auto text-xs text-white/40">{channels.length.toLocaleString('pt-BR')} fontes cadastradas</span></div>

      <div className="grid min-h-[65vh] grid-cols-1 gap-4 lg:grid-cols-[240px_340px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          <div className="border-b border-white/[.08] px-3 py-3">
            <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#e6b85c]">Navegue por</p>
            <h2 className="mt-1 text-sm font-semibold text-white">Categorias</h2>
          </div>
          <nav aria-label="Categorias de canais" className="flex gap-2 overflow-x-auto p-2 lg:max-h-[68vh] lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto">
            {grouped.map((group) => {
              const Icon = categoryIcons[group.category] ?? Sparkles
              const active = selectedCategory === group.category
              return <button key={group.category} type="button" onClick={() => { setActiveCategory(group.category); setSearch('') }} aria-pressed={active} className={"group flex min-h-[54px] min-w-[190px] items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition duration-200 lg:min-w-0 lg:w-full " + (active ? "border-[#e6b85c]/60 bg-gradient-to-r from-[#e6b85c]/20 to-[#e6b85c]/5 shadow-[0_0_18px_rgba(230,184,92,.08)]" : "border-white/[.08] bg-[#0c1012] hover:border-[#e6b85c]/35 hover:bg-[#171c1e]")}>
                <span className={"grid size-9 shrink-0 place-items-center rounded-lg transition " + (active ? "bg-[#e6b85c] text-[#17120a]" : "bg-white/[.06] text-[#e6b85c] group-hover:bg-[#e6b85c]/15")}><Icon size={17} /></span>
                <span className="min-w-0 flex-1"><span className={"block truncate text-[10px] font-semibold leading-snug " + (active ? "text-[#f4d18b]" : "text-white/85")}>{categoryLabels[group.category] ?? group.category}</span><span className="mt-1 block text-[9px] text-white/35">{group.groups.length} canais</span></span>
              </button>
            })}
          </nav>
        </aside>
        <aside className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          <div className="border-b border-white/[.08] p-3">
            <label className="flex items-center gap-2 rounded-lg border border-white/[.08] bg-[#080b0d] px-3 py-2"><Search size={14} className="text-white/35" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nesta seção..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" /></label>
            <div className="mt-3 flex items-center justify-between gap-2"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#e6b85c]">Canais da seção</p><h2 className="mt-1 text-sm font-semibold text-white">{categoryLabels[selectedCategory] ?? 'Canais'}</h2></div><span className="rounded-full bg-white/[.06] px-2 py-1 text-[10px] text-white/45">{visibleChannels.length}</span></div>
          </div>
          <div className="max-h-[68vh] overflow-y-auto p-2">
            {visibleChannels.map((item) => <div key={item.name} className="mb-2 rounded-lg border border-white/[.05] bg-[#0c1012] p-2">
              <div className="flex items-center gap-2 px-1 py-1"><span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-[#22282a] text-[#e6b85c]"><ChannelLogo channel={item.variants[0]} /></span><span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/85">{item.name}</span><span className="text-[9px] text-white/30">{item.variants.length > 1 ? item.variants.length + ' versões' : ''}</span></div>
              <div className="flex flex-wrap gap-1.5 pb-1 pl-11">{item.variants.map((variant) => <button key={variant.id} type="button" onClick={() => onPlayChannel(variant)} className={"inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[10px] transition " + (selectedChannel?.id === variant.id || (activeName === item.name && selectedChannel?.quality === variant.quality) ? "border-[#e6b85c]/45 bg-[#e6b85c]/15 text-[#f0ca76]" : "border-white/[.08] bg-[#171c1e] text-white/55 hover:border-white/20 hover:text-white")}><Play size={9} fill="currentColor" />{variant.quality}</button>)}</div>
            </div>)}
            {!visibleChannels.length && <p className="px-3 py-8 text-center text-xs text-white/40">Nenhum canal encontrado nesta seção.</p>}
          </div>
        </aside>
        <main className="min-w-0 overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          {selectedChannel && playerContent ? <div><div className="flex items-center gap-2 border-b border-white/[.08] px-4 py-3"><Signal size={14} className="text-[#e6b85c]" /><div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{baseName(selectedChannel.name)}</p><p className="text-[10px] text-white/40">Versão {selectedChannel.quality ?? qualityFromName(selectedChannel.name)} · transmissão ao vivo</p></div></div>{playerContent}</div> : <div className="grid min-h-[60vh] place-items-center px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[.04] text-white/30"><Tv size={25} /></span><h2 className="mt-4 text-sm font-semibold text-white/70">Escolha um canal para assistir</h2><p className="mt-2 max-w-sm text-xs leading-5 text-white/35">Escolha uma categoria na lateral, selecione um canal e a transmissão aparecerá aqui.</p></div></div>}
        </main>
      </div>
      <div className="grid min-h-[65vh] grid-cols-1 gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          <div className="border-b border-white/[.08] p-3">
            <label className="flex items-center gap-2 rounded-lg border border-white/[.08] bg-[#080b0d] px-3 py-2"><Search size={14} className="text-white/35" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nesta seção..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" /></label>
            <div className="mt-3 flex items-center justify-between gap-2"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#e6b85c]">Seção selecionada</p><h2 className="mt-1 text-sm font-semibold text-white">{categoryLabels[selectedCategory] ?? 'Canais'}</h2></div><span className="rounded-full bg-white/[.06] px-2 py-1 text-[10px] text-white/45">{visibleChannels.length}</span></div>
          </div>
          <div className="max-h-[68vh] overflow-y-auto p-2">
            {visibleChannels.map((item) => <div key={item.name} className="mb-2 rounded-lg border border-white/[.05] bg-[#0c1012] p-2">
              <div className="flex items-center gap-2 px-1 py-1"><span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-[#22282a] text-[#e6b85c]"><ChannelLogo channel={item.variants[0]} /></span><span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/85">{item.name}</span><span className="text-[9px] text-white/30">{item.variants.length > 1 ? item.variants.length + ' versões' : ''}</span></div>
              <div className="flex flex-wrap gap-1.5 pb-1 pl-11">{item.variants.map((variant) => <button key={variant.id} type="button" onClick={() => onPlayChannel(variant)} className={"inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[10px] transition " + (selectedChannel?.id === variant.id || (activeName === item.name && selectedChannel?.quality === variant.quality) ? "border-[#e6b85c]/45 bg-[#e6b85c]/15 text-[#f0ca76]" : "border-white/[.08] bg-[#171c1e] text-white/55 hover:border-white/20 hover:text-white")}><Play size={9} fill="currentColor" />{variant.quality}</button>)}</div>
            </div>)}
            {!visibleChannels.length && <p className="px-3 py-8 text-center text-xs text-white/40">Nenhum canal encontrado nesta seção.</p>}
          </div>
        </aside>
        <main className="min-w-0 overflow-hidden rounded-2xl border border-white/[.08] bg-[#101416]">
          {selectedChannel && playerContent ? <div><div className="flex items-center gap-2 border-b border-white/[.08] px-4 py-3"><Signal size={14} className="text-[#e6b85c]" /><div className="min-w-0"><p className="truncate text-xs font-semibold text-white">{baseName(selectedChannel.name)}</p><p className="text-[10px] text-white/40">Versão {selectedChannel.quality ?? qualityFromName(selectedChannel.name)} · transmissão ao vivo</p></div></div>{playerContent}</div> : <div className="grid min-h-[60vh] place-items-center px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[.04] text-white/30"><Tv size={25} /></span><h2 className="mt-4 text-sm font-semibold text-white/70">Escolha um canal para assistir</h2><p className="mt-2 max-w-sm text-xs leading-5 text-white/35">Escolha uma seção nos botões acima e selecione a qualidade do canal. O player ficará aberto enquanto você navega.</p></div></div>}
        </main>
      </div>
    </section>
  )
}
