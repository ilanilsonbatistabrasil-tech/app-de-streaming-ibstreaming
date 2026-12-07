'use client'

import { useEffect, useRef, useState } from 'react'
import { AudioLines, Captions, ExternalLink, Gauge, LockKeyhole, Maximize, Monitor, MoreVertical, ShieldCheck, Tv, X, Play, Pause, Volume2, VolumeX } from 'lucide-react'
import type { TitleRecord } from './title-card'
import type { StreamResult } from './streaming-app'

type ShakaTrack = {
  id: number
  language?: string
  label?: string | null
  active?: boolean
  height?: number
  bandwidth?: number
}

type ShakaPlayerInstance = {
  configure: (config: Record<string, unknown>) => boolean
  load: (uri: string, startTime?: number) => Promise<void>
  destroy: () => Promise<void>
  getAudioTracks: () => ShakaTrack[]
  selectAudioTrack: (track: ShakaTrack) => void
  getTextTracks: () => ShakaTrack[]
  selectTextTrack: (track: ShakaTrack) => void
  getVariantTracks: () => ShakaTrack[]
  selectVariantTrack: (track: ShakaTrack, clearBuffer?: boolean) => void
  setTextTrackVisibility: (visible: boolean) => void
  addEventListener: (type: string, listener: EventListener) => void
  removeEventListener: (type: string, listener: EventListener) => void
}

type ShakaApi = {
  polyfill: {
    installAll: () => void
  }
  Player: {
    new (video: HTMLVideoElement): ShakaPlayerInstance
    isBrowserSupported: () => boolean
  }
}

function getOfficialServiceUrl(source: string | null): string | null {
  if (!source) return null

  try {
    const url = new URL(source)
    if (url.protocol !== 'https:') return null

    const host = url.hostname.toLowerCase()
    const officialHosts = [
      'netflix.com',
      'primevideo.com',
      'amazon.com',
      'disneyplus.com',
      'max.com',
      'hbomax.com',
      'paramountplus.com',
      'globoplay.globo.com',
      'tv.apple.com',
    ]

    return officialHosts.some(
      (domain) => host === domain || host.endsWith('.' + domain),
    ) ? url.toString() : null
  } catch {
    return null
  }
}

function getTrailerEmbedUrl(source: string | null): string | null {
  if (!source) return null

  try {
    const url = new URL(source)
    if (url.protocol !== 'https:') return null

    const host = url.hostname.toLowerCase()

    if (host === 'youtu.be') {
      const id = url.pathname.slice(1)
      return /^[A-Za-z0-9_-]{11}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null
    }

    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
      const id = url.pathname.startsWith('/embed/')
        ? url.pathname.split('/')[2]
        : url.searchParams.get('v')

      return id && /^[A-Za-z0-9_-]{11}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null
    }

    if (host === 'vimeo.com' || host === 'www.vimeo.com') {
      const id = url.pathname.split('/').filter(Boolean)[0]
      return id && /^\\d+$/.test(id)
        ? `https://player.vimeo.com/video/${id}`
        : null
    }

    return null
  } catch {
    return null
  }
}

function formatPlayerTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const minutes = Math.floor(value / 60)
  const seconds = Math.floor(value % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
}

function getTrackLabel(track: ShakaTrack, index: number) {
  return track.label || track.language || `Faixa ${index + 1}`
}

export function PlayerDialog({
  title,
  stream,
  loading,
  message,
  onClose,
  onVerifyPin,
  onSaveProgress,
  initialTime,
  onSavePlaybackTime,
  onClearPlayback,
}: {
  title: TitleRecord
  stream: StreamResult | null
  loading: boolean
  message?: string | null
  onClose: () => void
  onVerifyPin: (pin: string) => Promise<StreamResult>
  onSaveProgress: (percent: number) => Promise<void>
  initialTime: number
  onSavePlaybackTime: (seconds: number) => void
  onClearPlayback: () => void
}) {
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [checkingPin, setCheckingPin] = useState(false)
  const [playbackError, setPlaybackError] = useState('')
  const [audioTracks, setAudioTracks] = useState<ShakaTrack[]>([])
  const [textTracks, setTextTracks] = useState<ShakaTrack[]>([])
  const [qualityTracks, setQualityTracks] = useState<ShakaTrack[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [playbackRate, setPlaybackRate] = useState('1')
  const [selectedQuality, setSelectedQuality] = useState('auto')
  const [selectedTextId, setSelectedTextId] = useState('')
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isMuted, setIsMuted] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const playerRef = useRef<ShakaPlayerInstance | null>(null)
  const lastSavedAt = useRef(0)
  const restoredTimeRef = useRef(false)

  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    const dialog = dialogRef.current

    if (!dialog) return

    const getFocusable = () => Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getAttribute('aria-hidden') !== 'true')

    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab') return

      const focusable = getFocusable()
      if (!focusable.length) {
        event.preventDefault()
        dialog?.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [])

  const playable = stream?.status === 'ok' && Boolean(stream.video_url)
  const requiresPin = stream?.status === 'pin'

  // Links externos só podem aparecer depois da autorização do Supabase.
  const officialUrl = playable
    ? getOfficialServiceUrl(stream?.video_url ?? null)
    : null

  const trailerUrl = playable
    ? getTrailerEmbedUrl(stream?.video_url ?? null)
    : null

  const source = stream?.video_url ?? ''
  // URLs sem extensão conhecida também são tratadas como manifestos adaptativos.
  // Isso cobre endpoints HLS/DASH assinados que não terminam em .m3u8 ou .mpd.
  const isAdaptiveManifest = !/\.(mp4|m4v|webm|ogv)(?:$|[?#])/i.test(source)

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setCheckingPin(true)
    setPinError('')

    try {
      const result = await onVerifyPin(pin)

      if (result.status !== 'ok') {
        setPinError(
          result.status === 'pin'
            ? 'PIN incorreto. Tente novamente.'
            : 'Não foi possível liberar este título.',
        )
        setPin('')
      }
    } catch {
      setPinError('Não foi possível validar o PIN. Tente novamente.')
    } finally {
      setCheckingPin(false)
    }
  }

  async function saveVideoProgress(
    video: HTMLVideoElement,
    force = false,
  ) {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return

    onSavePlaybackTime(video.currentTime)

    const now = Date.now()

    if (!force && now - lastSavedAt.current < 15000) return

    lastSavedAt.current = now

    const percent = video.ended
      ? 100
      : Math.min(
          99,
          Math.floor((video.currentTime / video.duration) * 100),
        )

    await onSaveProgress(percent)
  }

  useEffect(() => {
    const video = videoRef.current

    if (!playable || !video || !source || officialUrl || trailerUrl) {
      return
    }

    // Captura uma referência não nula para uso dentro das funções assíncronas.
    const activeVideo = video

    let cancelled = false

    setPlaybackError('')
    setAudioTracks([])
    setTextTracks([])
    setQualityTracks([])
    setSelectedQuality('auto')
    setSelectedTextId('')
    setPlaybackRate('1')
    setIsPlaying(false)
    setIsMuted(false)
    setCurrentTime(0)
    setDuration(0)
    activeVideo.playbackRate = 1
    activeVideo.muted = false
    setSettingsOpen(false)
    restoredTimeRef.current = false
    lastSavedAt.current = 0

    const refreshTracks = () => {
      const currentPlayer = playerRef.current
      if (!currentPlayer) return

      setAudioTracks(currentPlayer.getAudioTracks())
      setTextTracks(currentPlayer.getTextTracks())
      setQualityTracks(currentPlayer.getVariantTracks())
    }

    const handlePlayerError: EventListener = (event) => {
      const detail = (event as CustomEvent).detail
      const code = detail?.code

      console.error('[IBStreaming Shaka] Erro de reprodução:', detail)

      if (!cancelled) {
        setPlaybackError(
          code
            ? `Falha na reprodução (código ${code}). Confira a fonte, o formato, o DRM e as permissões do servidor.`
            : 'Não foi possível reproduzir este conteúdo. Confira a fonte e as permissões do servidor.',
        )
      }
    }

    async function startPlayback() {
      try {
        if (isAdaptiveManifest) {
          const imported = await import('shaka-player') as unknown as {
            default?: ShakaApi
          } & ShakaApi

          const shaka = imported.default ?? imported

          if (cancelled) return

          shaka.polyfill.installAll()

          if (!shaka.Player.isBrowserSupported()) {
            throw new Error('Navegador incompatível com Shaka Player.')
          }

          const currentPlayer = new shaka.Player(activeVideo)
          playerRef.current = currentPlayer

          currentPlayer.addEventListener('error', handlePlayerError)
          currentPlayer.addEventListener('trackschanged', refreshTracks)
          currentPlayer.addEventListener('variantchanged', refreshTracks)

          // Mantém a adaptação automática de qualidade.
          currentPlayer.configure({
            streaming: {
              bufferingGoal: 30,
              rebufferingGoal: 2,
            },
          })

          await currentPlayer.load(
            source,
            initialTime > 0 ? initialTime : undefined,
          )

          if (cancelled) return

          // Inicia sempre sem legendas selecionadas automaticamente.
          currentPlayer.setTextTrackVisibility(false)
          refreshTracks()
          setPlaybackError('')
        } else {
          // MP4 e outras fontes progressivas compatíveis com o navegador.
          activeVideo.src = source
          activeVideo.load()
        }
      } catch (error) {
        console.error('[IBStreaming Shaka] Falha ao iniciar:', error)

        if (!cancelled) {
          setPlaybackError(
            'Não foi possível iniciar o vídeo. Confira o endereço, o formato, o CORS e as configurações de reprodução.',
          )
        }
      }
    }

    activeVideo.onerror = () => {
      if (!cancelled) {
        setPlaybackError(
          'O navegador não conseguiu abrir esta fonte. Confira o endereço, o formato e as permissões CORS.',
        )
      }
    }

    void startPlayback()

    return () => {
      cancelled = true

      activeVideo.pause()
      activeVideo.onerror = null
      activeVideo.removeAttribute('src')
      activeVideo.load()

      const currentPlayer = playerRef.current
      playerRef.current = null

      if (currentPlayer) {
        currentPlayer.removeEventListener('error', handlePlayerError)
        currentPlayer.removeEventListener('trackschanged', refreshTracks)
        currentPlayer.removeEventListener('variantchanged', refreshTracks)
        void currentPlayer.destroy()
      }
    }
  }, [
    playable,
    source,
    isAdaptiveManifest,
    officialUrl,
    trailerUrl,
    initialTime,
  ])

  function changeAudioTrack(id: string) {
    const currentPlayer = playerRef.current
    const selected = audioTracks.find((track) => String(track.id) === id)

    if (!currentPlayer || !selected) return

    try {
      currentPlayer.selectAudioTrack(selected)
      setAudioTracks(currentPlayer.getAudioTracks())
    } catch (error) {
      console.error('[IBStreaming] Falha ao selecionar áudio:', error)
      setPlaybackError('Não foi possível alterar a faixa de áudio.')
    }
  }

  function changeQuality(id: string) {
    const currentPlayer = playerRef.current
    if (!currentPlayer) return
    try {
      if (id === 'auto') {
        currentPlayer.configure({ abr: { enabled: true } })
        setSelectedQuality('auto')
      } else {
        const selected = qualityTracks.find((track) => String(track.id) === id)
        if (!selected) return
        currentPlayer.configure({ abr: { enabled: false } })
        currentPlayer.selectVariantTrack(selected, true)
        setSelectedQuality(id)
      }
    } catch (error) {
      console.error('[IBStreaming] Falha ao selecionar qualidade:', error)
      setPlaybackError('Não foi possível alterar a qualidade deste vídeo.')
    }
  }

  function changeTextTrack(id: string) {
    const currentPlayer = playerRef.current
    if (!currentPlayer) return

    const selected = id === ''
      ? null
      : textTracks.find((track) => String(track.id) === id) ?? null

    try {
      if (selected) {
        currentPlayer.selectTextTrack(selected)
        currentPlayer.setTextTrackVisibility(true)
        setSelectedTextId(id)
      } else {
        currentPlayer.setTextTrackVisibility(false)
        setSelectedTextId('')
      }
      setTextTracks(currentPlayer.getTextTracks())
    } catch (error) {
      console.error('[IBStreaming] Falha ao selecionar legenda:', error)
      setPlaybackError('Não foi possível alterar as legendas.')
    }
  }

  const activeAudio = audioTracks.find((track) => track.active)

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-title"
        className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-[#101315] shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-white/[.08] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#e6b85c]">
              IBStreaming Player
            </p>
            <h2
              id="player-title"
              className="mt-1 truncate text-base font-semibold text-white"
            >
              {title.title}
            </h2>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar player"
            className="grid size-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/[.08] hover:text-white"
          >
            <X size={19} />
          </button>
        </header>

        <div className="bg-black">
          {playable && source && !officialUrl && !trailerUrl ? (
            <div className="relative">
            <video
              ref={videoRef}
              playsInline
              disablePictureInPicture
              preload="metadata"
              aria-label={`Reproduzir ${title.title}`}
              className="aspect-video w-full"
              onPlay={() => setIsPlaying(true)}
              onTimeUpdate={(event) => {
                setCurrentTime(event.currentTarget.currentTime)
                setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)
                void saveVideoProgress(event.currentTarget)
              }}
              onLoadedMetadata={(event) => {
                setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)
                const video = event.currentTarget

                if (
                  !isAdaptiveManifest &&
                  !restoredTimeRef.current &&
                  initialTime > 0 &&
                  Number.isFinite(video.duration) &&
                  initialTime < video.duration
                ) {
                  video.currentTime = initialTime
                }

                restoredTimeRef.current = true
              }}
              onPause={(event) => {
                setIsPlaying(false)
                void saveVideoProgress(event.currentTarget, true)
              }}
              onEnded={(event) => {
                void saveVideoProgress(event.currentTarget, true)
                  .finally(onClearPlayback)
              }}
            />
            <div className="flex flex-wrap items-center gap-3 bg-[#101315] px-4 py-3 text-white">
              <button type="button" aria-label={isPlaying ? 'Pausar' : 'Reproduzir'} onClick={() => {
                const video = videoRef.current
                if (!video) return
                if (video.paused) void video.play().catch(() => setPlaybackError('O navegador bloqueou o início da reprodução. Tente novamente.'))
                else video.pause()
              }} className="rounded-md p-2 hover:bg-white/10">
                {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <span className="text-xs tabular-nums text-white/70">{formatPlayerTime(currentTime)}</span>
              <input aria-label="Posição do vídeo" type="range" min={0} max={duration || 0} step={1} value={Math.min(currentTime, duration || 0)} onChange={(event) => {
                const value = Number(event.target.value)
                if (videoRef.current) videoRef.current.currentTime = value
                setCurrentTime(value)
              }} className="min-w-0 flex-1 accent-[#e6b85c]" />
              <span className="text-xs tabular-nums text-white/70">{formatPlayerTime(duration)}</span>
              <button type="button" aria-label={isMuted ? 'Ativar som' : 'Silenciar'} onClick={() => {
                const video = videoRef.current
                if (!video) return
                video.muted = !video.muted
                setIsMuted(video.muted)
              }} className="rounded-md p-2 hover:bg-white/10">
                {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <button type="button" aria-label="Tela cheia" onClick={() => {
                const video = videoRef.current
                if (video?.requestFullscreen) void video.requestFullscreen()
              }} className="rounded-md p-2 hover:bg-white/10"><Maximize size={18} /></button>
              <div className="relative">
                <button type="button" aria-label="Mais configurações do player" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((open) => !open)} className="rounded-md p-2 hover:bg-white/10"><MoreVertical size={19} /></button>
                {settingsOpen && (
                  <div className="absolute bottom-12 right-0 z-40 w-[min(22rem,calc(100vw-2rem))] max-h-[min(75vh,34rem)] overflow-y-auto rounded-2xl border border-[#e6b85c]/20 bg-[#111516]/[.98] p-4 text-xs text-white shadow-[0_20px_60px_rgba(0,0,0,.65)] backdrop-blur-xl">
                    <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
                      <div><p className="text-sm font-semibold text-white">Configurações do player</p><p className="mt-1 text-[11px] text-white/45">Personalize sua reprodução</p></div>
                      <span className="rounded-full border border-[#e6b85c]/25 bg-[#e6b85c]/10 px-2 py-1 text-[10px] font-medium text-[#e6b85c]">IB</span>
                    </div>
                    <div className="space-y-2.5">
                      <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                        <div className="mb-2 flex items-start gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><AudioLines size={16} /></span><div className="min-w-0 flex-1"><p className="font-semibold text-white">Áudio</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Selecionar idioma ou faixa disponível</p></div></div>
                        <select aria-label="Selecionar áudio" value={activeAudio ? String(activeAudio.id) : (audioTracks[0] ? String(audioTracks[0].id) : '')} onChange={(event)=>changeAudioTrack(event.target.value)} disabled={audioTracks.length<2} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60 disabled:cursor-not-allowed disabled:opacity-70">
                          {audioTracks.length ? audioTracks.map((track,index)=><option key={track.id} value={String(track.id)}>{getTrackLabel(track,index)}</option>) : <option value="">Não disponível nesta fonte</option>}
                        </select>
                      </section>
                      <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                        <div className="mb-2 flex items-start gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Captions size={16} /></span><div className="min-w-0 flex-1"><p className="font-semibold text-white">Legendas</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Ativar, desativar e escolher idioma</p></div></div>
                        <select aria-label="Selecionar legendas" value={selectedTextId} onChange={(event)=>changeTextTrack(event.target.value)} disabled={!textTracks.length} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60 disabled:cursor-not-allowed disabled:opacity-70">
                          <option value="">Desativadas</option>
                          {textTracks.map((track,index)=><option key={track.id} value={String(track.id)}>{getTrackLabel(track,index)}</option>)}
                          {!textTracks.length && <option value="" disabled>Não disponível nesta fonte</option>}
                        </select>
                      </section>
                      <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                        <div className="mb-2 flex items-start gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Monitor size={16} /></span><div className="min-w-0 flex-1"><p className="font-semibold text-white">Qualidade</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Automática ou resolução disponível</p></div></div>
                        <select aria-label="Selecionar qualidade" value={selectedQuality} onChange={(event)=>changeQuality(event.target.value)} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60">
                          <option value="auto">Automática (recomendado)</option>
                          {Array.from(new Map(qualityTracks.map((track)=>[track.height ?? track.id,track])).values()).map((track)=><option key={track.id} value={String(track.id)}>{track.height ? `${track.height}p` : `Faixa ${track.id}`}</option>)}
                        </select>
                      </section>
                      <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                        <div className="mb-2 flex items-start gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Gauge size={16} /></span><div className="min-w-0 flex-1"><p className="font-semibold text-white">Velocidade</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">0,75x, normal, 1,25x, 1,5x e 2x</p></div></div>
                        <select aria-label="Selecionar velocidade" value={playbackRate} onChange={(event)=>{const value=event.target.value;setPlaybackRate(value);if(videoRef.current)videoRef.current.playbackRate=Number(value)}} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60">
                          <option value="0.75">0,75x</option><option value="1">Normal</option><option value="1.25">1,25x</option><option value="1.5">1,5x</option><option value="2">2x</option>
                        </select>
                      </section>
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
          ) : officialUrl ? (
            <div className="grid aspect-video place-items-center p-6 text-center">
              <div className="max-w-md">
                <span className="mx-auto grid size-12 place-items-center rounded-full border border-white/10 bg-white/[.05] text-white/70">
                  <ExternalLink size={22} />
                </span>
                <p className="mt-4 text-sm font-semibold text-white">
                  Continue no serviço oficial
                </p>
                <p className="mt-2 text-xs leading-5 text-white/45">
                  Este título usa reprodução protegida pelo provedor. Abra a página oficial e entre na sua conta para assistir.
                </p>
                <a
                  href={officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#e6b85c] px-5 text-xs font-semibold text-[#16130b] hover:bg-[#f0ca76]"
                >
                  Abrir serviço oficial <ExternalLink size={14} />
                </a>
              </div>
            </div>
          ) : trailerUrl ? (
            <div className="aspect-video bg-black">
              <iframe
                src={trailerUrl}
                title={`Trailer de ${title.title}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
          ) : (
            <div className="grid aspect-video place-items-center p-6 text-center">
              {loading ? (
                <div role="status" className="text-sm text-white/60">
                  <span className="mx-auto mb-3 block size-5 animate-spin rounded-full border-2 border-white/20 border-t-[#e6b85c]" />
                  Verificando acesso ao título…
                </div>
              ) : requiresPin ? (
                <div className="w-full max-w-sm">
                  <span className="mx-auto grid size-12 place-items-center rounded-full border border-white/10 bg-white/[.05] text-white/75">
                    <LockKeyhole size={21} />
                  </span>

                  <p className="mt-4 text-sm font-semibold text-white">
                    Digite o PIN do perfil
                  </p>

                  <form onSubmit={verify} className="mt-4 flex gap-2">
                    <label className="sr-only" htmlFor="player-pin">
                      PIN do perfil
                    </label>

                    <input
                      id="player-pin"
                      className="field-dark min-w-0 flex-1"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={8}
                      value={pin}
                      onChange={(event) => setPin(event.target.value)}
                      placeholder="Digite o PIN"
                    />

                    <button
                      type="submit"
                      disabled={checkingPin || !pin}
                      className="rounded-lg bg-[#e6b85c] px-4 text-xs font-semibold text-[#16130b] disabled:opacity-50"
                    >
                      {checkingPin ? 'Verificando…' : 'Confirmar'}
                    </button>
                  </form>

                  {pinError && (
                    <p role="alert" className="mt-3 text-xs text-[#f0a891]">
                      {pinError}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <span className="mx-auto grid size-12 place-items-center rounded-full border border-white/10 bg-white/[.05] text-white/70">
                    <ShieldCheck size={22} />
                  </span>

                  <p role="status" className="mt-4 text-sm font-medium text-white/80">
                    {playbackError ||
                      message ||
                      (stream?.status === 'ok'
                        ? 'Vídeo ainda não cadastrado'
                        : 'Preparando reprodução…')}
                  </p>

                  {stream?.status !== 'ok' &&
                    stream?.status !== 'sem_video' && (
                      <div className="mt-3 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[.12em] text-white/40">
                        <Tv size={13} />
                        Acesso conferido antes da reprodução
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </div>



        {stream?.credit !== null && stream?.credit !== undefined && (
          <p className="border-t border-white/[.08] px-5 py-3 text-xs text-white/55 sm:px-6">
            Crédito:{' '}
            <span className="font-medium text-white/80">
              {stream.credit}
            </span>
          </p>
        )}
      </section>
    </div>
  )
}
