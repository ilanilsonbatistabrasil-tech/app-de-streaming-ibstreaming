'use client'

import { useMemo, useState } from 'react'
import { CalendarDays, CirclePlay, Radio, Tv } from 'lucide-react'

type Channel = { id: string; name: string; kids: boolean; stream_url: string | null; categories: string[]; logo_url: string | null; metadata_status: string; category_basis: string }
type Schedule = { channel_id: string; slot: number; program: string }

const categoryLabels: Record<string, string> = {
  general: 'Geral',
  entertainment: 'Entretenimento',
  movies: 'Filmes',
  kids: 'Infantil',
  series: 'Séries',
  sports: 'Esportes',
  news: 'Notícias',
  documentary: 'Documentários',
  music: 'Música',
  religious: 'Religiosos',
  legislative: 'Institucional',
  lifestyle: 'Estilo de vida',
  education: 'Educação',
  weather: 'Clima',
  business: 'Negócios',
  comedy: 'Comédia',
  cooking: 'Culinária',
  animation: 'Animação',
  family: 'Família',
  classic: 'Clássicos',
  culture: 'Cultura',
  outdoor: 'Ao ar livre',
  auto: 'Automóveis',
  science: 'Ciência',
  travel: 'Viagem',
  shop: 'Compras',
}

function ChannelLogo({ channel }: { channel: Channel }) {
  const [failed, setFailed] = useState(false)
  if (!channel.logo_url || failed) return <Tv size={18} />
  return <img src={channel.logo_url} alt={`Logo ${channel.name}`} loading="lazy" className="size-full object-contain bg-white p-1" onError={() => setFailed(true)} />
}

export function TvGuide({ channels, schedule, onPlayChannel }: { channels: Channel[]; schedule: Schedule[]; onPlayChannel: (channel: Channel) => void }) {
  const byChannel = useMemo(() => {
    const map = new Map<string, Schedule[]>()
    schedule.forEach((item) => map.set(item.channel_id, [...(map.get(item.channel_id) ?? []), item]))
    map.forEach((items) => items.sort((a, b) => a.slot - b.slot))
    return map
  }, [schedule])
  const currentHour = new Date().getHours()
  const groupedChannels = useMemo(() => {
    const groups = new Map<string, Channel[]>()
    channels.forEach((channel) => {
      const category = channel.categories?.[0] || 'other'
      groups.set(category, [...(groups.get(category) ?? []), channel])
    })
    return [...groups.entries()].sort(([a], [b]) => {
      if (a === 'other') return 1
      if (b === 'other') return -1
      return (categoryLabels[a] ?? a).localeCompare(categoryLabels[b] ?? b, 'pt-BR')
    })
  }, [channels])

  const renderChannel = (channel: Channel) => (
    <div key={channel.id} className="grid grid-cols-[150px_minmax(0,1fr)] px-4 py-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:px-6">
      <button type="button" onClick={() => onPlayChannel(channel)} className="flex items-center gap-3 self-center text-left">
        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#22282a] text-[#e6b85c]">
          <ChannelLogo channel={channel} /> from 'react'
import { CalendarDays, CirclePlay, Radio, Tv } from 'lucide-react'

type Channel = { id: string; name: string; kids: boolean; stream_url: string | null; categories: string[]; logo_url: string | null; metadata_status: string; category_basis: string }
type Schedule = { channel_id: string; slot: number; program: string }

const categoryLabels: Record<string, string> = {
  general: 'Geral',
  entertainment: 'Entretenimento',
  movies: 'Filmes',
  kids: 'Infantil',
  series: 'Séries',
  sports: 'Esportes',
  news: 'Notícias',
  documentary: 'Documentários',
  music: 'Música',
  religious: 'Religiosos',
  legislative: 'Institucional',
  lifestyle: 'Estilo de vida',
  education: 'Educação',
  weather: 'Clima',
  business: 'Negócios',
  comedy: 'Comédia',
  cooking: 'Culinária',
  animation: 'Animação',
  family: 'Família',
  classic: 'Clássicos',
  culture: 'Cultura',
  outdoor: 'Ao ar livre',
  auto: 'Automóveis',
  science: 'Ciência',
  travel: 'Viagem',
  shop: 'Compras',
}

function ChannelLogo({ channel }: { channel: Channel }) {
  const [failed, setFailed] = useState(false)
  if (!channel.logo_url || failed) return <Tv size={18} />
  return <img src={channel.logo_url} alt={`Logo ${channel.name}`} loading="lazy" className="size-full object-contain bg-white p-1" onError={() => setFailed(true)} />
}

export function TvGuide({ channels, schedule, onPlayChannel }: { channels: Channel[]; schedule: Schedule[]; onPlayChannel: (channel: Channel) => void }) {
  const byChannel = useMemo(() => {
    const map = new Map<string, Schedule[]>()
    schedule.forEach((item) => map.set(item.channel_id, [...(map.get(item.channel_id) ?? []), item]))
    map.forEach((items) => items.sort((a, b) => a.slot - b.slot))
    return map
  }, [schedule])
  const currentHour = new Date().getHours()
  const groupedChannels = useMemo(() => {
    const groups = new Map<string, Channel[]>()
    channels.forEach((channel) => {
      const category = channel.categories?.[0] || 'other'
      groups.set(category, [...(groups.get(category) ?? []), channel])
    })
    return [...groups.entries()].sort(([a], [b]) => {
      if (a === 'other') return 1
      if (b === 'other') return -1
      return (categoryLabels[a] ?? a).localeCompare(categoryLabels[b] ?? b, 'pt-BR')
    })
  }, [channels])

  const renderChannel = (channel: Channel) => (
    <div key={channel.id} className="grid grid-cols-[150px_minmax(0,1fr)] px-4 py-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:px-6">
      <button type="button" onClick={() => onPlayChannel(channel)} className="flex items-center gap-3 self-center text-left">
        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#22282a] text-[#e6b85c]">
          {channel.logo_url ? <img src={channel.logo_url} alt={`Logo ${channel.name}`} loading="lazy" className="size-full object-contain bg-white p-1" onError={(event) => { event.currentTarget.style.display = 'none' }} /> : <Tv size={18} />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-white/85">{channel.name}</span>
          <span className="mt-1 block text-[10px] text-white/40">{channel.stream_url ? 'Assistir ao vivo' : channel.kids ? 'Infantil' : 'Entretenimento'}</span>
          {channel.category_basis === 'name_keyword_heuristic' || channel.category_basis === 'source_kids_flag' ? <span className="mt-1 inline-block rounded bg-white/[.06] px-1.5 py-0.5 text-[9px] text-white/40">Categoria sugerida</span> : null}
        </span>
      </button>
      <div className="flex min-w-0 gap-2 overflow-x-auto pb-1">
        {(byChannel.get(channel.id) ?? []).map((item) => <div key={`${item.channel_id}-${item.slot}`} className={`relative min-w-[145px] flex-1 rounded-xl border px-3 py-3 ${item.slot === currentHour ? 'border-[#e6b85c]/35 bg-[#e6b85c]/[.08]' : 'border-white/[.06] bg-[#15191b]'}`}><span className="text-[10px] font-medium text-white/40">{String(item.slot).padStart(2, '0')}:00</span><p className="mt-1 truncate text-xs font-medium text-white/80">{item.program}</p>{item.slot === currentHour && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[#e6b85c]" aria-label="No ar agora" />}</div>)}
        {!byChannel.get(channel.id)?.length && <p className="self-center px-2 text-xs text-white/35">Programação indisponível.</p>}
      </div>
    </div>
  )

  return (
    <section className="mx-auto max-w-[1440px] px-5 pb-20 pt-8 sm:px-8 lg:px-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-[#e6b85c]"><Radio size={14} />Ao vivo</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Guia de programação</h1><p className="mt-2 text-sm text-white/50">Canais organizados por categoria, com logos quando disponíveis.</p></div>
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#111416] px-3 py-2 text-xs text-white/55"><CalendarDays size={14} />{new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</div>
      </div>
      {channels.length === 0 ? <div className="rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center"><Tv size={28} className="mx-auto text-white/25" /><p className="mt-4 text-sm text-white/55">Nenhum canal está disponível neste momento.</p></div> : <div className="space-y-8">
        {groupedChannels.map(([category, items]) => <section key={category} className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101315]">
          <header className="flex items-center justify-between border-b border-white/[.08] px-4 py-3 sm:px-6"><h2 className="text-sm font-semibold text-white/85">{categoryLabels[category] ?? (category === 'other' ? 'Outros canais' : category)}</h2><span className="text-[10px] text-white/40">{items.length} canais</span></header>
          <div className="grid grid-cols-[150px_minmax(0,1fr)] border-b border-white/[.08] px-4 py-3 sm:grid-cols-[220px_minmax(0,1fr)] sm:px-6"><span className="text-[10px] font-semibold uppercase tracking-[.15em] text-white/35">Canal</span><div className="flex justify-between text-[10px] font-semibold uppercase tracking-[.12em] text-white/35"><span>Grade do dia</span><span>Horário de Brasília</span></div></div>
          <div className="divide-y divide-white/[.06]">{items.map(renderChannel)}</div>
        </section>)}
      </div>}
      <p className="mt-4 text-xs leading-5 text-white/35">As categorias sem correspondência confirmada são identificadas como sugestões. A presença de um logo não confirma que a transmissão esteja ativa; selecione o canal para testar a reprodução.</p>
    </section>
  )
}
