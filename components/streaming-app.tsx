'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import Image from 'next/image'
import type { User } from '@supabase/supabase-js'
import { Bookmark, Check, ChevronDown, CircleHelp, Clapperboard, Film, LogOut, Menu, Play, Radio, Search, Shield, Sparkles, UserRound, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AuthScreen } from './auth-screen'
import { PublicLanding } from './public-landing'
import { ProfilePicker } from './profile-picker'
import { TitleCard, type TitleRecord } from './title-card'
import { TvGuide } from './tv-guide'
import { AdminPanel } from './admin-panel'
import { PlayerDialog } from './player-dialog'
import { StreamingServicesCatalog } from './streaming-services'
import { PremiumSubscriptionCard } from './premium-subscription-card'

const supabase = createClient()
type Profile = { id: string; name: string; kids: boolean }
type Account = { id: string; name: string; role: string; plan_id: string }
type SavedRow = { title_id: number; added_at: string }
type ProgressRow = { title_id: number; percent: number; updated_at: string }
type Channel = { id: string; name: string; kids: boolean; stream_url: string | null; stream_urls?: string[]; categories: string[]; logo_url: string | null; metadata_status: string; category_basis: string; quality?: string }
type Schedule = { channel_id: string; slot: number; program: string }
type View = 'inicio' | 'lista' | 'ao-vivo' | 'admin'

export type StreamResult = { status: string; video_url: string | null; credit: number | string | null }

const streamMessages: Record<string, string> = {
  plano: 'Seu plano não inclui este título',
  infantil: 'Indisponível no perfil infantil',
  pin: 'Digite o PIN do perfil',
  indisponivel: 'Indisponível na sua região',
  sem_video: 'Vídeo ainda não cadastrado',
  erro: 'Não foi possível validar o acesso ao vídeo. O player continua aberto; tente novamente.',
}

function SectionHeading({ eyebrow, title, trailing }: { eyebrow: string; title: string; trailing?: React.ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#e6b85c]">{eyebrow}</p><h2 className="mt-1.5 text-xl font-semibold tracking-tight text-white">{title}</h2></div>{trailing}</div>
}

type HlsAudioTrack = { id: number; name?: string; lang?: string; language?: string; default?: boolean }
type NativeAudioTrack = { id?: string; label?: string; language?: string; enabled: boolean }
type NativeAudioTrackList = { length: number; [index: number]: NativeAudioTrack }
type HlsInstance = {
  loadSource: (url: string) => void
  attachMedia: (media: HTMLVideoElement) => void
  startLoad: () => void
  recoverMediaError: () => void
  on: (event: string, callback: (_event: string, data: { fatal?: boolean; type?: string; details?: string; audioTracks?: HlsAudioTrack[] }) => void) => void
  audioTracks: HlsAudioTrack[]
  audioTrack: number
  levels: Array<{ height?: number; bitrate?: number; name?: string }>
  currentLevel: number
  subtitleTracks: Array<{ id: number; name?: string; lang?: string; language?: string }>
  subtitleTrack: number
  subtitleDisplay: boolean
  destroy: () => void
}
type HlsConstructor = {
  new (config?: { enableWorker?: boolean }): HlsInstance
  isSupported: () => boolean
  Events: { ERROR: string; AUDIO_TRACKS_UPDATED: string; LEVELS_UPDATED: string; SUBTITLE_TRACKS_UPDATED: string }
}
type WindowWithHls = Window & { Hls?: HlsConstructor }

function audioLanguageCode(track: { lang?: string; language?: string; name?: string; label?: string }): string {
  return (track.lang || track.language || '').trim().toLowerCase().replaceAll('_', '-')
}

function isPortugueseBrazil(track: { lang?: string; language?: string; name?: string; label?: string }): boolean {
  const language = audioLanguageCode(track)
  return language === 'pt-br' || language === 'por-br' || language.startsWith('pt-br-')
}

function isPortuguese(track: { lang?: string; language?: string; name?: string; label?: string }): boolean {
  const language = audioLanguageCode(track)
  return language === 'pt' || language === 'por' || language.startsWith('pt-') || language.startsWith('por-')
}

function preferredPortugueseTrack<T extends { lang?: string; language?: string; name?: string; label?: string }>(tracks: T[]): number {
  const brazilian = tracks.findIndex(isPortugueseBrazil)
  if (brazilian >= 0) return brazilian
  return tracks.findIndex(isPortuguese)
}

function isOfficialEmbedUrl(source: string | null): boolean {
  if (!source) return false

  try {
    const url = new URL(source)
    if (url.protocol !== 'https:') return false

    const isCameraEmbed =
      (url.hostname === 'www.camara.leg.br' && url.pathname.startsWith('/tv/aovivo/embed')) ||
      (url.hostname === 'www2.camara.leg.br' && url.pathname === '/camaranoticias/tv/embedAoVivo.html')
    const isTvBrasilEmbed =
      url.hostname === 'aovivo.ebc.com.br' && url.pathname === '/embed-tvbrasil.html'
    const isTvSenadoEmbed =
      url.hostname === 'www.youtube.com' && url.pathname.startsWith('/embed/') && url.pathname.slice(7).length === 11 && /^[A-Za-z0-9_-]+$/.test(url.pathname.slice(7))

    const isTvCulturaEmbed =
      url.hostname === 'culturaplay.tvcultura.com.br' && url.pathname === '/channels/14/embed'

    return isCameraEmbed || isTvBrasilEmbed || isTvSenadoEmbed || isTvCulturaEmbed
  } catch {
    return false
  }
}

function LiveChannelPlayer({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<HlsInstance | null>(null)
  const [playerMessage, setPlayerMessage] = useState('Preparando transmissão…')
  const [audioTracks, setAudioTracks] = useState<HlsAudioTrack[]>([])
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(-1)
  const [nativeAudioAvailable, setNativeAudioAvailable] = useState(false)
  const [qualityLevels, setQualityLevels] = useState<Array<{ height?: number; bitrate?: number; name?: string }>>([])
  const [selectedQuality, setSelectedQuality] = useState(-1)
  const [subtitleTracks, setSubtitleTracks] = useState<Array<{ id: number; name?: string; lang?: string; language?: string }>>([])
  const [selectedSubtitleTrack, setSelectedSubtitleTrack] = useState(-1)
  const [playbackRate, setPlaybackRate] = useState('1')

  const isOfficialEmbed = isOfficialEmbedUrl(channel.stream_url)

  useEffect(() => {
    const video = videoRef.current
    const sources = [...new Set((channel.stream_urls?.length ? channel.stream_urls : [channel.stream_url]).filter((url): url is string => Boolean(url)))]
    const source = sources[0]
    if (!video || !source || isOfficialEmbed) return

    let hls: HlsInstance | null = null
    let shakaPlayer: { load: (url: string) => Promise<void>; destroy: () => Promise<void> } | null = null
    let cancelled = false
    let sourceIndex = 0
    let recoveryAttempts = 0
    const tryNextSource = () => {
      if (cancelled || sourceIndex >= sources.length - 1) return false
      sourceIndex += 1
      setPlayerMessage(`A fonte falhou. Tentando alternativa ${sourceIndex + 1} de ${sources.length}…`)
      if (hls) hls.loadSource(sources[sourceIndex])
      else if (shakaPlayer) {
        void shakaPlayer.load(sources[sourceIndex]).catch((error) => {
          console.error('[IBStreaming DASH] Fonte alternativa falhou:', error)
          if (!tryNextSource()) setPlayerMessage('Nenhuma fonte alternativa desta transmissão pôde ser carregada.')
        })
      } else {
        video.src = sources[sourceIndex]
        void video.play().catch(() => setPlayerMessage('Fonte alternativa carregada. Clique em reproduzir.'))
      }
      return true
    }

    const choosePreferredNativeTrack = () => {
      const nativeTracks = (video as HTMLVideoElement & { audioTracks?: NativeAudioTrackList }).audioTracks
      if (!nativeTracks?.length) return
      const tracks = Array.from({ length: nativeTracks.length }, (_, index) => nativeTracks[index])
      setNativeAudioAvailable(true)
      const preferred = preferredPortugueseTrack(tracks)
      if (preferred >= 0) {
        tracks.forEach((track, index) => { track.enabled = index === preferred })
        setSelectedAudioTrack(preferred)
        setPlayerMessage('Áudio em português selecionado automaticamente.')
      }
    }

    const startPlayback = async () => {
      if (cancelled) return
      const Hls = (window as WindowWithHls).Hls

      // DASH (.mpd) usa o Shaka Player já instalado no projeto.
      if (/\.mpd(?:$|[?#])/i.test(source)) {
        try {
          const imported = await import('shaka-player') as unknown as {
            default?: { polyfill: { installAll: () => void }; Player: { new (media: HTMLVideoElement): { load: (url: string) => Promise<void>; destroy: () => Promise<void> } ; isBrowserSupported: () => boolean } }
          } & { polyfill: { installAll: () => void }; Player: { new (media: HTMLVideoElement): { load: (url: string) => Promise<void>; destroy: () => Promise<void> }; isBrowserSupported: () => boolean } }
          const shaka = imported.default ?? imported
          if (cancelled) return
          shaka.polyfill.installAll()
          if (!shaka.Player.isBrowserSupported()) throw new Error('Navegador incompatível com DASH.')
          shakaPlayer = new shaka.Player(video)
          setPlayerMessage('Carregando transmissão DASH…')
          await shakaPlayer.load(source)
          if (!cancelled) setPlayerMessage('Transmissão DASH carregada. Se necessário, clique em reproduzir.')
        } catch (error) {
          console.error('[IBStreaming DASH] Falha ao iniciar:', error)
          // Se o manifesto DASH falhar, tenta a próxima fonte cadastrada
          // usando o mesmo Shaka Player antes de encerrar a reprodução.
          if (!cancelled && shakaPlayer && tryNextSource()) return
          if (!cancelled) setPlayerMessage('Não foi possível abrir esta transmissão DASH. A fonte pode estar indisponível, bloqueada por CORS/região ou sem permissões.')
        }
        return
      }

      if (Hls?.isSupported()) {
        hls = new Hls({ enableWorker: true })
        hlsRef.current = hls
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
          const tracks = data.audioTracks ?? hls?.audioTracks ?? []
          if (cancelled) return
          setAudioTracks(tracks)
          if (tracks.length) {
            const preferred = preferredPortugueseTrack(tracks)
            if (preferred >= 0 && hls) {
              hls.audioTrack = preferred
              setSelectedAudioTrack(preferred)
              setPlayerMessage('Áudio em português selecionado automaticamente.')
            } else {
              setSelectedAudioTrack(hls?.audioTrack ?? -1)
              setPlayerMessage('Não foi encontrada faixa em português. Mantendo o áudio original disponível.')
            }
          }
        })
        hls.loadSource(source)
        hls.attachMedia(video)
        hls.on(Hls.Events.LEVELS_UPDATED, () => {
          setQualityLevels(hls?.levels ?? [])
        })
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
          setSubtitleTracks(hls?.subtitleTracks ?? [])
          setSelectedSubtitleTrack(hls?.subtitleTrack ?? -1)
        })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || cancelled) return
          // Recupera falhas transitórias antes de abandonar a fonte atual.
          if (data.type === 'networkError' && recoveryAttempts < 2) {
            recoveryAttempts += 1
            setPlayerMessage('Instabilidade de rede. Tentando reconectar à transmissão…')
            hls?.startLoad()
            return
          }
          if (data.type === 'mediaError' && recoveryAttempts < 3) {
            recoveryAttempts += 1
            setPlayerMessage('Recuperando o decodificador de vídeo…')
            hls?.recoverMediaError()
            return
          }
          if (!tryNextSource()) setPlayerMessage('Falha ao carregar o canal. A fonte não respondeu ou está bloqueada por CORS, região ou permissões do servidor.')
          else recoveryAttempts = 0
        })
        setPlayerMessage('Carregando transmissão HLS e verificando idiomas de áudio…')
        return
      }

      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = source
        video.addEventListener('loadedmetadata', choosePreferredNativeTrack)
        setPlayerMessage('Reproduzindo HLS nativo. A seleção manual de qualidade depende dos recursos do navegador.')
        void video.play().catch(() => setPlayerMessage('Clique em reproduzir. Se não funcionar, confira o endereço e as permissões da transmissão.'))
        return
      }

      setPlayerMessage('Este navegador não oferece suporte à reprodução HLS.')
    }

    const existingHlsScript = document.querySelector<HTMLScriptElement>('script[data-ib-hls="true"]')
    if ((window as WindowWithHls).Hls) {
      startPlayback()
    } else if (existingHlsScript) {
      existingHlsScript.addEventListener('load', startPlayback, { once: true })
      existingHlsScript.addEventListener('error', () => setPlayerMessage('Não foi possível carregar o módulo de reprodução HLS.'), { once: true })
    } else {
      const script = document.createElement('script')
      script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.min.js'
      script.async = true
      script.dataset.ibHls = 'true'
      script.onload = startPlayback
      script.onerror = () => setPlayerMessage('Não foi possível carregar o módulo de reprodução HLS.')
      document.head.appendChild(script)
    }

    video.onerror = () => { if (!tryNextSource()) setPlayerMessage('O navegador não conseguiu abrir nenhuma fonte desta transmissão. Verifique URL, formato e acesso do servidor.') }
    return () => {
      cancelled = true
      video.pause()
      video.removeEventListener('loadedmetadata', choosePreferredNativeTrack)
      video.removeAttribute('src')
      video.load()
      video.onerror = null
      hls?.destroy()
      hlsRef.current = null
      if (shakaPlayer) void shakaPlayer.destroy()
      shakaPlayer = null
      setAudioTracks([])
      setSelectedAudioTrack(-1)
      setNativeAudioAvailable(false)
      setQualityLevels([])
      setSelectedQuality(-1)
      setSubtitleTracks([])
      setSelectedSubtitleTrack(-1)
    }
  }, [channel.id, channel.stream_url, channel.stream_urls?.join('|'), isOfficialEmbed])

  function changeAudioTrack(value: string) {
    const index = Number(value)
    if (!Number.isInteger(index) || index < 0) return
    if (hlsRef.current) {
      hlsRef.current.audioTrack = index
      setSelectedAudioTrack(index)
      return
    }
    const video = videoRef.current
    const tracks = (video as (HTMLVideoElement & { audioTracks?: NativeAudioTrackList }) | null)?.audioTracks
    if (!tracks || index >= tracks.length) return
    for (let i = 0; i < tracks.length; i += 1) tracks[i].enabled = i === index
    setSelectedAudioTrack(index)
  }

  function changeSubtitleTrack(value: string) {
    const index = Number(value)
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = index
      hlsRef.current.subtitleDisplay = index >= 0
      setSelectedSubtitleTrack(index)
      return
    }
    const tracks = videoRef.current?.textTracks
    if (tracks && index >= -1 && index < tracks.length) {
      for (let i = 0; i < tracks.length; i += 1) tracks[i].mode = index === i ? 'showing' : 'disabled'
      setSelectedSubtitleTrack(index)
    }
  }

  function changeQuality(value: string) {
    const level = Number(value)
    if (!Number.isInteger(level)) return
    if (hlsRef.current) {
      hlsRef.current.currentLevel = level
      setSelectedQuality(level)
    }
  }

  function changeSpeed(value: string) {
    setPlaybackRate(value)
    if (videoRef.current) videoRef.current.playbackRate = Number(value)
  }

  return (
    <div>
      {isOfficialEmbed ? (
        <iframe
          src={channel.stream_url ?? undefined}
          title={`Transmissão ao vivo - ${channel.name}`}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full bg-black"
        />
      ) : (
        <video ref={videoRef} controls autoPlay playsInline preload="none" className="aspect-video w-full bg-black" />
      )}
      {!isOfficialEmbed && audioTracks.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-white/[.06] px-5 py-3">
          <label htmlFor="live-audio-track" className="text-xs font-medium text-white/65">Áudio</label>
          <select id="live-audio-track" value={selectedAudioTrack >= 0 ? String(selectedAudioTrack) : ''} onChange={(event) => changeAudioTrack(event.target.value)} className="max-w-full rounded-lg border border-white/10 bg-[#191e20] px-3 py-2 text-xs text-white">
            {audioTracks.map((track, index) => <option key={track.id} value={index}>{track.name || track.lang || track.language || `Faixa ${index + 1}`}{isPortugueseBrazil(track) ? ' · Português (Brasil)' : isPortuguese(track) ? ' · Português' : ''}</option>)}
          </select>
          <span className="text-[10px] text-white/35">A seleção automática prioriza Português (Brasil).</span>
        </div>
      )}
      {!isOfficialEmbed && <div className="flex flex-wrap items-center gap-2 border-t border-white/[.06] px-5 py-3">
        <label className="flex items-center gap-2 text-[10px] text-white/55">Legendas
          <select aria-label="Selecionar legendas" value={String(selectedSubtitleTrack)} onChange={(event) => changeSubtitleTrack(event.target.value)} disabled={!subtitleTracks.length && !(videoRef.current?.textTracks.length)} className="rounded-lg border border-white/10 bg-[#191e20] px-2 py-2 text-[10px] text-white disabled:opacity-50">
            <option value="-1">Desativadas</option>
            {subtitleTracks.map((track, index) => <option key={track.id} value={index}>{track.name || track.lang || track.language || `Legenda ${index + 1}`}</option>)}
            {!subtitleTracks.length && Array.from(videoRef.current?.textTracks ?? []).map((track, index) => <option key={index} value={index}>{track.label || track.language || `Legenda ${index + 1}`}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[10px] text-white/55">Qualidade
          <select aria-label="Selecionar qualidade" value={String(selectedQuality)} onChange={(event) => changeQuality(event.target.value)} disabled={!qualityLevels.length} className="rounded-lg border border-white/10 bg-[#191e20] px-2 py-2 text-[10px] text-white disabled:opacity-50">
            <option value="-1">Automática</option>
            {qualityLevels.map((level, index) => <option key={index} value={index}>{level.name || (level.height ? `${level.height}p` : level.bitrate ? `${Math.round(level.bitrate / 1000)} kbps` : `Nível ${index + 1}`)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[10px] text-white/55">Velocidade
          <select aria-label="Selecionar velocidade" value={playbackRate} onChange={(event) => changeSpeed(event.target.value)} className="rounded-lg border border-white/10 bg-[#191e20] px-2 py-2 text-[10px] text-white">
            {['0.5','0.75','1','1.25','1.5','1.75','2'].map((rate) => <option key={rate} value={rate}>{rate === '1' ? 'Normal' : `${rate}x`}</option>)}
          </select>
        </label>
      </div>}
      {!isOfficialEmbed && nativeAudioAvailable && <p className="px-5 text-[10px] text-white/35">As faixas de áudio disponíveis são controladas pelo navegador.</p>}
      <p role="status" className="px-5 py-3 text-xs text-white/45">{playerMessage}</p>
      <div className="flex justify-end px-5 pb-4">
        <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/[.06]">Fechar</button>
      </div>
    </div>
  )
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="rounded-2xl border border-dashed border-white/10 bg-white/[.015] px-5 py-14 text-center"><CircleHelp size={25} className="mx-auto text-white/25" /><p className="mt-4 text-sm font-medium text-white/70">{title}</p><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-white/40">{description}</p></div>
}

export function StreamingApp() {
  const [view, setView] = useState<View>('inicio')
  const [showLogin, setShowLogin] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileReady, setProfileReady] = useState(false)
  const [streamResult, setStreamResult] = useState<StreamResult | null>(null)
  const [streamLoading, setStreamLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [type, setType] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState<'error' | 'success'>('error')
  const [playerTitle, setPlayerTitle] = useState<TitleRecord | null>(null)
  const [playerChannel, setPlayerChannel] = useState<Channel | null>(null)
  const [resumeAtSeconds, setResumeAtSeconds] = useState(0)
  const restoredPlaybackKeyRef = useRef<string | null>(null)
  const { data: user, isLoading: authLoading, error: authError, mutate: refreshUser } = useSWR<User | null>('ibstreaming-user', async () => {
    const { data, error } = await supabase.auth.getUser()
    // Sem sessão é um estado normal para quem ainda não entrou; não deve
    // disparar retries do SWR nem desmontar o formulário de login.
    if (error) {
      if (error.name === 'AuthSessionMissingError' || error.code === 'session_not_found') return null
      throw error
    }
    return data.user
  }, { shouldRetryOnError: false })
  const userId = user?.id
  const playbackStorageKey = userId && profile ? `ibstreaming-playback:${userId}:${profile.id}` : null
  useEffect(() => {
    console.info('[IBStreaming login] Estado de autenticação', { loading: authLoading, hasUser: Boolean(user), hasError: Boolean(authError) })
  }, [authLoading, user, authError])
  const { data: account } = useSWR<Account | null>(userId ? ['account', userId] : null, async () => {
    const { data, error } = await supabase.from('accounts').select('id,name,role,plan_id').eq('id', userId).maybeSingle()
    if (error) return null
    return data
  })
  const { data: profiles = [], isLoading: profilesLoading, mutate: refreshProfiles } = useSWR<Profile[]>(userId ? ['profiles', userId] : null, async () => {
    const { data, error } = await supabase.from('profiles').select('id,name,kids').order('created_at')
    if (error) throw error
    return data ?? []
  })
  const { data: catalog = [], isLoading: catalogLoading, error: catalogError } = useSWR<TitleRecord[]>(profile ? ['catalog', profile.id, debouncedQuery, type] : null, async () => {
    const { data, error } = await supabase.rpc('get_catalog', { p_profile: profile!.id, p_region: 'BR', p_q: debouncedQuery || null, p_type: type || null })
    if (error) throw error
    return (data ?? []) as TitleRecord[]
  }, { keepPreviousData: true })
  // Catálogo completo e independente para a seção Por plataforma.
  // Os filtros de tipo e busca de Explore o catálogo não devem alterar esta lista.
  const { data: platformCatalog = [] } = useSWR<TitleRecord[]>(profile ? ['platform-catalog', profile.id] : null, async () => {
    const { data, error } = await supabase.rpc('get_catalog', { p_profile: profile!.id, p_region: 'BR', p_q: null, p_type: null })
    if (error) throw error
    return (data ?? []) as TitleRecord[]
  }, { keepPreviousData: true })
  const { data: savedRows = [], mutate: refreshSaved } = useSWR<SavedRow[]>(profile ? ['saved', profile.id] : null, async () => {
    const { data, error } = await supabase.from('my_list').select('title_id,added_at').eq('profile_id', profile!.id).order('added_at', { ascending: false })
    if (error) throw error
    return data ?? []
  })
  const { data: progressRows = [], mutate: refreshProgress } = useSWR<ProgressRow[]>(profile ? ['progress', profile.id] : null, async () => {
    const { data, error } = await supabase.from('progress').select('title_id,percent,updated_at').eq('profile_id', profile!.id).order('updated_at', { ascending: false })
    if (error) throw error
    return data ?? []
  })
  const { data: channels = [] } = useSWR<Channel[]>(userId ? 'channels-with-catalog-metadata' : null, async () => {
    const pageSize = 1000
    const rows: Array<{ id: string; name: string; kids: boolean; stream_url: string | null; categories: string[] | null; logo_url: string | null; metadata_status: string; category_basis: string }> = []
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from('channel_catalog_preview')
        .select('id,name,kids,stream_url,categories,logo_url,metadata_status,category_basis')
        .order('name')
        .range(from, from + pageSize - 1)
      if (error) throw error
      const page = data ?? []
      rows.push(...page)
      if (page.length < pageSize) break
    }
    return rows.map((row) => ({ ...row, categories: row.categories ?? [] })) as Channel[]
  })
  const { data: schedule = [] } = useSWR<Schedule[]>(userId ? 'channel-schedule' : null, async () => {
    const { data, error } = await supabase.from('channel_schedule').select('channel_id,slot,program').order('slot')
    if (error) throw error
    return data ?? []
  })
  const savedIds = useMemo(() => savedRows.map((row) => row.title_id), [savedRows])
  const progressById = useMemo(() => new Map(progressRows.map((row) => [row.title_id, row.percent])), [progressRows])
  const titleMap = useMemo(() => new Map(catalog.map((item) => [item.id, item])), [catalog])
  const savedTitles = useMemo(() => savedIds.map((id) => titleMap.get(id)).filter((item): item is TitleRecord => Boolean(item) && (!profile?.kids || item!.age <= 10)), [savedIds, titleMap, profile?.kids])
  const continueTitles = useMemo(() => progressRows.filter((row) => row.percent > 0 && row.percent < 100).map((row) => titleMap.get(row.title_id)).filter((item): item is TitleRecord => Boolean(item) && (!profile?.kids || item!.age <= 10)), [progressRows, titleMap, profile?.kids])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!userId || profilesLoading) {
      setProfile(null)
      setProfileReady(false)
      return
    }

    const storageKey = `ibstreaming-profile:${userId}`
    const savedProfileId = window.localStorage.getItem(storageKey)
    const savedProfile = profiles.find((item) => item.id === savedProfileId)

    if (savedProfile) {
      setProfile(savedProfile)
    } else {
      setProfile(null)
      if (savedProfileId) window.localStorage.removeItem(storageKey)
    }
    setProfileReady(true)
  }, [userId, profiles, profilesLoading])

  useEffect(() => {
    if (!userId || !profileReady || !profile) return

    const savedView = window.localStorage.getItem(`ibstreaming-view:${userId}:${profile.id}`)
    const validViews: View[] = ['inicio', 'lista', 'ao-vivo', 'admin']
    const canRestore = savedView && validViews.includes(savedView as View) && (savedView !== 'admin' || account?.role === 'admin')
    setView(canRestore ? savedView as View : 'inicio')
  }, [userId, profile, profileReady, account?.role])

  function changeView(nextView: View) {
    setView(nextView)
    if (userId && profile) {
      window.localStorage.setItem(`ibstreaming-view:${userId}:${profile.id}`, nextView)
    }
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event: string) => {
      console.info('[IBStreaming login] Evento Supabase Auth:', event)
      window.setTimeout(() => refreshUser(), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [refreshUser])

  function showNotice(message: string, tone: 'error' | 'success' = 'error') {
    setNotice(message)
    setNoticeTone(tone)
    window.setTimeout(() => setNotice(''), 5200)
  }

  async function signOut() {
    if (userId) {
      window.localStorage.removeItem(`ibstreaming-profile:${userId}`)
      if (profile) window.localStorage.removeItem(`ibstreaming-view:${userId}:${profile.id}`)
    }
    await supabase.auth.signOut()
    setProfile(null)
    setView('inicio')
    await refreshUser(null)
  }

  async function toggleSaved(title: TitleRecord) {
    if (!profile) return
    const exists = savedIds.includes(title.id)
    const result = exists
      ? await supabase.from('my_list').delete().eq('profile_id', profile.id).eq('title_id', title.id)
      : await supabase.from('my_list').insert({ profile_id: profile.id, title_id: title.id })
    if (result.error) {
      showNotice('Não foi possível atualizar sua lista. Verifique a sessão do perfil.')
      return
    }
    await refreshSaved()
    showNotice(exists ? 'Removido da sua lista.' : 'Adicionado à sua lista.', 'success')
  }

  async function requestStream(title: TitleRecord, pin: string | null = null): Promise<StreamResult> {
    if (!profile) return { status: 'indisponivel', video_url: null, credit: null }
    const { data, error } = await supabase.rpc('get_stream', {
      p_profile: profile.id,
      p_title: title.id,
      p_region: 'BR',
      p_pin: pin,
    })
    if (error) throw error
    const row = Array.isArray(data) ? data[0] : data
    return {
      status: String(row?.status ?? 'indisponivel'),
      video_url: typeof row?.video_url === 'string' ? row.video_url : null,
      credit: row?.credit ?? null,
    }
  }

  async function playTitle(title: TitleRecord) {
    setPlayerTitle(title)
    setResumeAtSeconds(0)
    if (playbackStorageKey) window.localStorage.setItem(playbackStorageKey, JSON.stringify({ titleId: title.id, title, currentTime: 0 }))
    setStreamResult(null)
    setStreamLoading(true)
    try {
      setStreamResult(await requestStream(title))
    } catch (error) {
      console.error('[IBStreaming player] Falha ao validar o vídeo:', error)
      setStreamResult({ status: 'erro', video_url: null, credit: null })
      showNotice('Não foi possível validar o acesso ao vídeo. O player permanecerá aberto.')
    } finally {
      setStreamLoading(false)
    }
  }

  useEffect(() => {
    if (!playbackStorageKey || !profile || restoredPlaybackKeyRef.current === playbackStorageKey) return

    const raw = window.localStorage.getItem(playbackStorageKey)
    if (!raw) {
      restoredPlaybackKeyRef.current = playbackStorageKey
      return
    }

    try {
      const saved = JSON.parse(raw) as { titleId?: number; currentTime?: number; title?: TitleRecord }
      const savedTitle = saved.title && typeof saved.title.id === 'number' && typeof saved.title.title === 'string'
        ? saved.title
        : catalog.find((item) => item.id === Number(saved.titleId))

      // Registros antigos guardavam apenas o ID. Aguarda o catálogo antes
      // de decidir que o título não existe; registros novos já incluem o título.
      if (!savedTitle && catalogLoading) return
      if (!savedTitle) {
        restoredPlaybackKeyRef.current = playbackStorageKey
        window.localStorage.removeItem(playbackStorageKey)
        return
      }

      restoredPlaybackKeyRef.current = playbackStorageKey
      const savedTime = Number(saved.currentTime)
      setResumeAtSeconds(Number.isFinite(savedTime) && savedTime > 0 ? savedTime : 0)
      setPlayerTitle(savedTitle)
      setStreamResult(null)
      setStreamLoading(true)
      void requestStream(savedTitle).then(setStreamResult).catch((error) => {
        console.error('[IBStreaming player] Falha ao retomar o vídeo:', error)
        setStreamResult({ status: 'erro', video_url: null, credit: null })
        showNotice('Não foi possível validar o acesso para retomar este vídeo. O player permanecerá aberto.')
      }).finally(() => setStreamLoading(false))
    } catch {
      restoredPlaybackKeyRef.current = playbackStorageKey
      window.localStorage.removeItem(playbackStorageKey)
    }
  }, [playbackStorageKey, profile, catalog, catalogLoading])

  function savePlaybackTime(currentTime: number) {
    if (!playbackStorageKey || !playerTitle || !Number.isFinite(currentTime)) return
    window.localStorage.setItem(playbackStorageKey, JSON.stringify({ titleId: playerTitle.id, title: playerTitle, currentTime }))
  }

  function clearPlaybackResume() {
    if (playbackStorageKey) window.localStorage.removeItem(playbackStorageKey)
    setResumeAtSeconds(0)
  }

  async function verifyPin(pin: string) {
    if (!playerTitle) return { status: 'indisponivel', video_url: null, credit: null } as StreamResult
    setStreamLoading(true)
    try {
      const result = await requestStream(playerTitle, pin)
      setStreamResult(result)
      return result
    } catch {
      const result = { status: 'indisponivel', video_url: null, credit: null }
      setStreamResult(result)
      return result
    } finally {
      setStreamLoading(false)
    }
  }

  async function saveProgress(percent: number) {
    if (!profile || !playerTitle) return
    const existing = progressRows.some((row) => row.title_id === playerTitle.id)
    const result = existing
      ? await supabase.from('progress').update({ percent, updated_at: new Date().toISOString() }).eq('profile_id', profile.id).eq('title_id', playerTitle.id)
      : await supabase.from('progress').insert({ profile_id: profile.id, title_id: playerTitle.id, percent })
    if (result.error) {
      showNotice('Não foi possível salvar o progresso deste título.')
      return
    }
    await refreshProgress()
  }

  if (authError) return <AuthScreen onAuthenticated={() => refreshUser()} />
  if (authLoading && user === undefined) return <PublicLanding onLogin={() => setShowLogin(true)} />
  if (!user) return showLogin ? <AuthScreen onAuthenticated={() => refreshUser()} /> : <PublicLanding onLogin={() => setShowLogin(true)} />
  if (!profileReady) return <main className="grid min-h-screen place-items-center bg-[#080a0c]"><div className="flex items-center gap-3 text-sm text-white/55"><span className="size-4 animate-spin rounded-full border-2 border-white/15 border-t-[#e6b85c]" />Carregando seus perfis…</div></main>
  if (!profile) return <ProfilePicker profiles={profiles} onCreated={() => refreshProfiles()} onSelect={(selected) => { window.localStorage.setItem(`ibstreaming-profile:${userId}`, selected.id); setProfile(selected); window.localStorage.setItem(`ibstreaming-view:${userId}:${selected.id}`, 'inicio'); setView('inicio') }} />

  const isAdmin = account?.role === 'admin'
  const visibleChannels = profile.kids ? channels.filter((channel) => channel.kids) : channels
  const renderCards = (items: TitleRecord[], showProgress = false) => items.length ? <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">{items.map((item) => <TitleCard key={item.id} title={item} progress={showProgress ? progressById.get(item.id) : undefined} saved={savedIds.includes(item.id)} onPlay={(selected) => playTitle(selected)} onToggleList={toggleSaved} />)}</div> : null

  const navItems: { key: View; label: string; icon: React.ReactNode }[] = [
    { key: 'inicio', label: 'Explorar', icon: <Clapperboard size={16} /> },
    { key: 'lista', label: 'Minha lista', icon: <Bookmark size={16} /> },
    { key: 'ao-vivo', label: 'Ao vivo', icon: <Radio size={16} /> },
    ...(isAdmin ? [{ key: 'admin' as const, label: 'Admin', icon: <Shield size={16} /> }] : []),
  ]

  return <main className="min-h-screen bg-[#080a0c] text-white">
    <header className="sticky top-0 z-40 border-b border-white/[.06] bg-[#080a0c]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-[1600px] items-center gap-5 px-4 sm:px-7 lg:px-10">
        <a href="#inicio" onClick={(event) => { event.preventDefault(); changeView('inicio') }} aria-label="IBStreaming, início" className="inline-flex shrink-0 items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-[#e6b85c] text-[#16130b]"><Film size={17} /></span><span className="hidden text-[14px] font-bold tracking-[.12em] sm:inline">IB<span className="text-[#e6b85c]">STREAMING</span></span></a>
        <nav aria-label="Navegação principal" className={`${mobileNavOpen ? 'absolute left-0 right-0 top-[68px] flex border-b border-white/[.08] bg-[#0c0f10] px-4 py-3 shadow-xl' : 'hidden'} items-center gap-1 md:static md:flex md:border-0 md:bg-transparent md:p-0 md:shadow-none`}>
          {navItems.map((item) => <button key={item.key} type="button" onClick={() => { changeView(item.key); setMobileNavOpen(false) }} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${view === item.key ? 'bg-white/[.08] text-white' : 'text-white/50 hover:bg-white/[.04] hover:text-white/85'}`}>{item.icon}<span>{item.label}</span></button>)}
        </nav>
        <button type="button" aria-label={mobileNavOpen ? 'Fechar menu' : 'Abrir menu'} onClick={() => setMobileNavOpen((open) => !open)} className="grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/[.06] md:hidden">{mobileNavOpen ? <X size={19} /> : <Menu size={19} />}</button>
        {view === 'inicio' && <label className="ml-auto hidden w-full max-w-[250px] items-center gap-2 rounded-lg border border-white/[.08] bg-[#111416] px-3 py-2 sm:flex"><Search size={15} className="shrink-0 text-white/35" /><input aria-label="Buscar no catálogo" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar títulos..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" /></label>}
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          {view === 'inicio' && <button type="button" aria-label="Buscar no catálogo" onClick={() => document.getElementById('mobile-search')?.focus()} className="grid size-9 place-items-center rounded-lg text-white/60 sm:hidden"><Search size={17} /></button>}
          <button type="button" onClick={() => setProfile(null)} className="flex items-center gap-2 rounded-lg border border-white/[.08] bg-[#111416] py-1.5 pl-1.5 pr-2.5 text-left hover:bg-white/[.07]" aria-label={`Trocar perfil, atual ${profile.name}`}><span className={`grid size-7 place-items-center rounded-md ${profile.kids ? 'bg-[#315d58]' : 'bg-[#553f3d]'}`}><UserRound size={14} /></span><span className="hidden max-w-24 truncate text-xs text-white/80 sm:block">{profile.name}</span><ChevronDown size={13} className="text-white/40" /></button>
          <button type="button" onClick={signOut} aria-label="Sair da conta" title="Sair da conta" className="grid size-9 place-items-center rounded-lg text-white/45 transition hover:bg-white/[.06] hover:text-white"><LogOut size={17} /></button>
        </div>
      </div>
      {view === 'inicio' && <label className="flex items-center gap-2 border-t border-white/[.05] bg-[#0c0f10] px-5 py-2.5 sm:hidden"><Search size={15} className="shrink-0 text-white/35" /><input id="mobile-search" aria-label="Buscar no catálogo" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar títulos..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35" /></label>}
    </header>

    {notice && <div role="status" className={`fixed right-4 top-[82px] z-50 max-w-[min(420px,calc(100vw-2rem))] rounded-xl border px-4 py-3 text-sm shadow-xl ${noticeTone === 'success' ? 'border-[#6da882]/25 bg-[#102017] text-[#b8e0c1]' : 'border-[#bb7459]/25 bg-[#231411] text-[#f1bd9f]'}`}><div className="flex items-start gap-2"><span className="mt-0.5">{noticeTone === 'success' ? <Check size={15} /> : <CircleHelp size={15} />}</span><span>{notice}</span></div></div>}

    {view === 'inicio' && <>
      {!query && !type && <section className="relative isolate min-h-[440px] overflow-hidden sm:min-h-[500px] lg:min-h-[535px]">
        <Image src="/images/ibstreaming-hero.png" alt="" fill priority sizes="100vw" className="absolute inset-0 -z-20 object-cover object-[center_42%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080a0c] via-[#080a0c]/85 to-[#080a0c]/10" /><div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080a0c] via-transparent to-[#080a0c]/15" />
        <div className="mx-auto flex min-h-[440px] max-w-[1600px] items-end px-5 pb-10 pt-20 sm:min-h-[500px] sm:px-8 sm:pb-14 lg:min-h-[535px] lg:px-12 lg:pb-16">
          <div className="max-w-xl"><p className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.22em] text-[#e6b85c]"><Sparkles size={14} />IBStreaming apresenta</p><h1 className="max-w-[540px] text-4xl font-semibold leading-[1.04] tracking-[-.04em] text-white sm:text-5xl lg:text-[62px]">Uma boa história muda tudo.</h1><p className="mt-4 max-w-md text-sm leading-6 text-white/65 sm:text-base">Descubra filmes, séries, animes e documentários feitos para o seu próximo momento inesquecível.</p><div className="mt-7 flex flex-wrap gap-3"><button type="button" onClick={() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#e6b85c] px-5 text-sm font-semibold text-[#16130b] transition hover:bg-[#f0ca76]"><Play size={16} fill="currentColor" />Explorar catálogo</button><button type="button" onClick={() => changeView('ao-vivo')} className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/20 bg-black/20 px-4 text-sm font-medium text-white/90 backdrop-blur transition hover:bg-white/10"><Radio size={15} />TV ao vivo</button></div></div>
        </div>
      </section>}
      {account && account.role !== 'admin' && <PremiumSubscriptionCard active={account.plan_id === 'premium'} />}
      <div className="mx-auto max-w-[1600px] px-5 pt-7 sm:px-8 lg:px-12"><StreamingServicesCatalog catalog={platformCatalog} savedIds={savedIds} progressById={progressById} onPlay={playTitle} onToggleList={toggleSaved} /></div>
      <section id="catalogo" className="mx-auto max-w-[1600px] px-5 pb-16 pt-7 sm:px-8 lg:px-12">
        {!query && !type && continueTitles.length > 0 && <div className="mb-10"><SectionHeading eyebrow="Continue de onde parou" title="Retomar reprodução" />{renderCards(continueTitles, true)}</div>}
        {!query && !type && <SectionHeading eyebrow="Feito para você" title="Explore o catálogo" trailing={<span className="text-xs text-white/40">{catalog.length} títulos</span>} />}
        <div className="mb-6 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por tipo de título">{[['', 'Todos'], ['filme', 'Filmes'], ['serie', 'Séries'], ['anime', 'Anime'], ['documentario', 'Documentários']].map(([value, label]) => <button key={value} type="button" onClick={() => setType(value)} aria-pressed={type === value} className={`shrink-0 rounded-full border px-3.5 py-2 text-xs transition ${type === value ? 'border-[#e6b85c]/40 bg-[#e6b85c]/10 text-[#f0ce82]' : 'border-white/[.08] text-white/55 hover:border-white/20 hover:text-white/85'}`}>{label}</button>)}</div>
        {catalogError ? <EmptyState title="Não foi possível carregar o catálogo" description="A chamada get_catalog não foi concluída. Verifique a conexão, a sessão e as permissões do banco e tente novamente." /> : catalogLoading && !catalog.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <div key={index} className="aspect-[.72] animate-pulse rounded-xl bg-[#15191b]" />)}</div> : renderCards(catalog) ?? <EmptyState title={query || type ? 'Nenhum título encontrado' : 'Seu catálogo está esperando por histórias'} description={query || type ? 'Tente ajustar a busca ou escolher outro filtro.' : 'Os títulos disponíveis para este perfil e região aparecerão aqui.'} />}
      </section>
    </>}

    {view === 'lista' && <section className="mx-auto max-w-[1600px] px-5 pb-20 pt-9 sm:px-8 lg:px-12"><SectionHeading eyebrow="Sua coleção pessoal" title="Minha lista" trailing={<span className="text-xs text-white/40">{savedTitles.length} títulos</span>} />{savedTitles.length ? renderCards(savedTitles, true) : <EmptyState title="Sua lista ainda está vazia" description="Use o ícone de marcador nos títulos para guardar aqui o que quer assistir depois." />}</section>}
    {view === 'ao-vivo' && <TvGuide channels={visibleChannels} selectedChannel={playerChannel} onPlayChannel={(channel) => { if (!channel.stream_url) { showNotice(`O canal ${channel.name} ainda não possui uma URL de transmissão cadastrada.`); return } setPlayerChannel(channel) }} playerContent={playerChannel ? <LiveChannelPlayer key={playerChannel.id} channel={playerChannel} onClose={() => setPlayerChannel(null)} /> : null} />}
    {view === 'admin' && (isAdmin ? <AdminPanel /> : <section className="mx-auto max-w-3xl px-5 py-24 text-center"><Shield size={28} className="mx-auto text-[#e6b85c]" /><h1 className="mt-4 text-2xl font-semibold text-white">Acesso restrito</h1><p className="mt-2 text-sm text-white/50">Esta área está disponível apenas para contas com role admin.</p></section>)}


    {playerTitle && <PlayerDialog key={playerTitle.id} title={playerTitle} stream={streamResult} loading={streamLoading} message={streamResult && streamMessages[streamResult.status]} initialTime={resumeAtSeconds} onClose={() => { clearPlaybackResume(); setPlayerTitle(null); setStreamResult(null) }} onVerifyPin={verifyPin} onSaveProgress={saveProgress} onSavePlaybackTime={savePlaybackTime} onClearPlayback={clearPlaybackResume} />}
    <footer className="border-t border-white/[.06] px-5 py-6 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-[1600px] flex-col gap-3 text-[10px] text-white/30 sm:flex-row sm:items-center sm:justify-between"><span className="flex items-center gap-2 tracking-[.12em]">IB<span className="text-[#e6b85c]/60">STREAMING</span><span className="tracking-normal">· © 2026</span></span><span>Catálogo e direitos sujeitos à disponibilidade por região.</span></div></footer>
  </main>
}
