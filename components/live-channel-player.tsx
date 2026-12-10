'use client'

import { useEffect, useRef, useState } from 'react'
import { AudioLines, Captions, Gauge, Maximize, Monitor, MoreVertical, Pause, Play, Volume2, VolumeX } from 'lucide-react'

type Channel = { id: string; name: string; kids: boolean; stream_url: string | null; backup_stream_url: string | null }

type Track = {
  id: number
  language?: string
  label?: string | null
  active?: boolean
  height?: number
  bandwidth?: number
}

type ShakaPlayer = {
  configure: (config: Record<string, unknown>) => boolean
  load: (uri: string) => Promise<void>
  destroy: () => Promise<void>
  getAudioTracks: () => Track[]
  selectAudioTrack: (track: Track) => void
  getTextTracks: () => Track[]
  selectTextTrack: (track: Track) => void
  getVariantTracks: () => Track[]
  selectVariantTrack: (track: Track, clearBuffer?: boolean) => void
  setTextTrackVisibility: (visible: boolean) => void
  addEventListener: (type: string, listener: EventListener) => void
  removeEventListener: (type: string, listener: EventListener) => void
}

type ShakaApi = {
  polyfill: { installAll: () => void }
  Player: {
    new (video: HTMLVideoElement): ShakaPlayer
    isBrowserSupported: () => boolean
  }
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
      url.hostname === 'www.youtube.com' && url.pathname.startsWith('/embed/') &&
      url.pathname.slice(7).length === 11 && /^[A-Za-z0-9_-]+$/.test(url.pathname.slice(7))
    const isTvCulturaEmbed =
      url.hostname === 'culturaplay.tvcultura.com.br' && url.pathname === '/channels/14/embed'

    return isCameraEmbed || isTvBrasilEmbed || isTvSenadoEmbed || isTvCulturaEmbed
  } catch {
    return false
  }
}

function trackLabel(track: Track, index: number) {
  return track.label || track.language || `Faixa ${index + 1}`
}

function clock(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  return `${Math.floor(value / 60)}:${Math.floor(value % 60).toString().padStart(2, '0')}`
}

export function LiveChannelPlayer({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const playerRef = useRef<ShakaPlayer | null>(null)
  const userSelectedTextRef = useRef(false)
  const [playerMessage, setPlayerMessage] = useState('Preparando transmissão…')
  const [audioTracks, setAudioTracks] = useState<Track[]>([])
  const [textTracks, setTextTracks] = useState<Track[]>([])
  const [qualityTracks, setQualityTracks] = useState<Track[]>([])
  const [selectedTextId, setSelectedTextId] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [playbackRate, setPlaybackRate] = useState('1')
  const [selectedQuality, setSelectedQuality] = useState('auto')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [attemptState, setAttemptState] = useState({ channelId: channel.id, attempt: 0 })

  const attemptIndex = attemptState.channelId === channel.id ? attemptState.attempt : 0
  const source = channel.stream_url
  const backupSource = channel.backup_stream_url
  // Páginas HTTPS não podem reproduzir com segurança uma origem HTTP externa:
  // o navegador bloqueia mixed content. Não reescrevemos HTTP para HTTPS,
  // pois isso não torna a origem segura nem garante que ela ofereça TLS.
  const sources = [source, backupSource].filter((item, index, all): item is string => {
    if (!item || all.indexOf(item) !== index) return false
    try {
      return new URL(item).protocol === 'https:'
    } catch {
      return false
    }
  })
  const activeSource = sources[Math.min(Math.floor(attemptIndex / 2), Math.max(0, sources.length - 1))] ?? null
  const officialEmbed = isOfficialEmbedUrl(source)

  useEffect(() => {
    const video = videoRef.current
    if (!video || officialEmbed) return
    if (!activeSource) {
      setPlayerMessage(source
        ? 'Esta transmissão não possui uma origem HTTPS válida. O navegador bloqueia fontes HTTP em páginas seguras; é necessário cadastrar uma URL HTTPS autorizada.'
        : 'Este canal ainda não possui uma URL de transmissão cadastrada.')
      return
    }
    const activeVideo = video

    let cancelled = false
    let recoveryScheduled = false
    let watchdog: ReturnType<typeof setTimeout> | null = null
    const maxAttempts = Math.max(1, sources.length) * 2
    const advanceAttempt = (reason: string) => {
      if (cancelled || recoveryScheduled) return
      recoveryScheduled = true
      if (watchdog) clearTimeout(watchdog)
      const nextAttempt = attemptIndex + 1
      if (nextAttempt >= maxAttempts) {
        setPlayerMessage('Não foi possível recuperar este canal. Confira a origem ou tente novamente manualmente.')
        setAttemptState({ channelId: channel.id, attempt: maxAttempts })
        return
      }
      setPlayerMessage(`${reason} Tentando recuperar a transmissão…`)
      setAttemptState({ channelId: channel.id, attempt: nextAttempt })
    }
    const armWatchdog = () => {
      if (watchdog) clearTimeout(watchdog)
      watchdog = setTimeout(() => advanceAttempt('A transmissão parou de responder.'), 20000)
    }
    if (attemptIndex >= maxAttempts) {
      setPlayerMessage('Não foi possível recuperar este canal. Confira a origem ou tente novamente manualmente.')
      return
    }
    let activePlayer: ShakaPlayer | null = null
    const progressive = /\.(mp4|m4v|webm|ogv)(?:$|[?#])/i.test(activeSource)

    setPlayerMessage('Preparando transmissão…')
    setAudioTracks([])
    setTextTracks([])
    setQualityTracks([])
    setSelectedQuality('auto')
    setSelectedTextId('')
    setPlaybackRate('1')
    setPlaying(false)
    setMuted(false)
    setCurrentTime(0)
    setDuration(0)
    activeVideo.playbackRate = 1
    activeVideo.muted = false
    setSettingsOpen(false)
    userSelectedTextRef.current = false

    const refreshTracks = () => {
      if (!activePlayer || cancelled) return
      const nextAudio = activePlayer.getAudioTracks()
      const nextText = activePlayer.getTextTracks()
      setAudioTracks(nextAudio)
      setTextTracks(nextText)
      setQualityTracks(activePlayer.getVariantTracks())

      // Alguns manifestos marcam uma legenda como padrão. Não a exibimos
      // automaticamente: o espectador decide se quer ativá-la.
      if (!userSelectedTextRef.current) {
        activePlayer.setTextTrackVisibility(false)
        setSelectedTextId('')
      }
    }

    const handleShakaError: EventListener = (event) => {
      const detail = (event as CustomEvent).detail
      console.error('[IBStreaming live Shaka] Erro:', detail)
      if (detail?.severity === 2) advanceAttempt('A origem apresentou uma falha crítica.')
    }

    async function start() {
      try {
        if (progressive) {
          activeVideo.src = activeSource
          activeVideo.load()
          setPlayerMessage('Transmissão carregada. Clique em reproduzir.')
          return
        }

        const imported = await import('shaka-player') as unknown as { default?: ShakaApi } & ShakaApi
        const shaka = imported.default ?? imported
        if (cancelled) return
        shaka.polyfill.installAll()

        if (!shaka.Player.isBrowserSupported()) {
          if (activeVideo.canPlayType('application/vnd.apple.mpegurl')) {
            activeVideo.src = activeSource
            activeVideo.load()
            setPlayerMessage('HLS nativo do navegador. Clique em reproduzir.')
            return
          }
          throw new Error('Navegador sem suporte ao Shaka Player.')
        }

        activePlayer = new shaka.Player(activeVideo)
        playerRef.current = activePlayer
        activePlayer.addEventListener('error', handleShakaError)
        activePlayer.addEventListener('trackschanged', refreshTracks)
        activePlayer.addEventListener('variantchanged', refreshTracks)

        // ABR permanece habilitado: a qualidade acompanha a largura de banda
        // e as variantes disponíveis no manifesto de cada canal.
        activePlayer.configure({
          abr: { enabled: true },
          manifest: { retryParameters: { maxAttempts: 4, baseDelay: 500, backoffFactor: 2, fuzzFactor: 0.5 } },
          streaming: {
            bufferingGoal: 30,
            rebufferingGoal: 2,
            retryParameters: { maxAttempts: 4, baseDelay: 500, backoffFactor: 2, fuzzFactor: 0.5 },
          },
        })

        await activePlayer.load(activeSource)
        if (cancelled) return
        activePlayer.setTextTrackVisibility(false)
        refreshTracks()
        setPlayerMessage('Transmissão pronta. Clique em reproduzir.')
      } catch (error) {
        console.error('[IBStreaming live] Não foi possível iniciar:', error)
        advanceAttempt('Não foi possível iniciar a origem atual.')
      }
    }

    activeVideo.onerror = () => advanceAttempt('O navegador não conseguiu abrir esta origem.')
    const handleWaiting = () => { if (!activeVideo.paused) armWatchdog() }
    const handlePlaying = () => { if (watchdog) clearTimeout(watchdog); watchdog = null; setPlayerMessage('Transmissão ao vivo') }
    activeVideo.addEventListener('waiting', handleWaiting)
    activeVideo.addEventListener('stalled', handleWaiting)
    activeVideo.addEventListener('playing', handlePlaying)

    void start()

    return () => {
      cancelled = true
      if (watchdog) clearTimeout(watchdog)
      activeVideo.removeEventListener('waiting', handleWaiting)
      activeVideo.removeEventListener('stalled', handleWaiting)
      activeVideo.removeEventListener('playing', handlePlaying)
      activeVideo.pause()
      activeVideo.onerror = null
      activeVideo.removeAttribute('src')
      activeVideo.load()
      const currentPlayer = playerRef.current
      playerRef.current = null
      activePlayer = null
      if (currentPlayer) {
        currentPlayer.removeEventListener('error', handleShakaError)
        currentPlayer.removeEventListener('trackschanged', refreshTracks)
        currentPlayer.removeEventListener('variantchanged', refreshTracks)
        void currentPlayer.destroy()
      }
    }
  }, [channel.id, source, backupSource, officialEmbed, attemptIndex])

  function changeAudio(id: string) {
    const player = playerRef.current
    const track = audioTracks.find((item) => String(item.id) === id)
    if (!player || !track) return
    try {
      player.selectAudioTrack(track)
      setAudioTracks(player.getAudioTracks())
    } catch (error) {
      console.error('[IBStreaming live] Falha ao trocar áudio:', error)
      setPlayerMessage('Não foi possível alterar o áudio deste canal.')
    }
  }

  function changeQuality(id: string) {
    const player = playerRef.current
    if (!player) return
    try {
      if (id === 'auto') {
        player.configure({ abr: { enabled: true } })
        setSelectedQuality('auto')
      } else {
        const track = qualityTracks.find((item) => String(item.id) === id)
        if (!track) return
        player.configure({ abr: { enabled: false } })
        player.selectVariantTrack(track, true)
        setSelectedQuality(id)
      }
    } catch (error) {
      console.error('[IBStreaming live] Falha ao alterar qualidade:', error)
      setPlayerMessage('Não foi possível alterar a qualidade desta transmissão.')
    }
  }

  function changeText(id: string) {
    const player = playerRef.current
    if (!player) return
    try {
      if (!id) {
        userSelectedTextRef.current = false
        player.setTextTrackVisibility(false)
        setSelectedTextId('')
      } else {
        const track = textTracks.find((item) => String(item.id) === id)
        if (!track) return
        userSelectedTextRef.current = true
        player.selectTextTrack(track)
        player.setTextTrackVisibility(true)
        setSelectedTextId(id)
      }
    } catch (error) {
      console.error('[IBStreaming live] Falha ao trocar legenda:', error)
      setPlayerMessage('Não foi possível alterar as legendas deste canal.')
    }
  }

  if (officialEmbed) {
    return (
      <div>
        <iframe
          src={source ?? undefined}
          title={`Transmissão ao vivo - ${channel.name}`}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full bg-black"
        />
        <p role="status" className="px-5 py-3 text-xs text-white/45">Transmissão incorporada pelo serviço oficial</p>
        <div className="flex justify-end px-5 pb-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/[.06]">Fechar</button>
        </div>
      </div>
    )
  }

  const activeAudio = audioTracks.find((track) => track.active)

  return (
    <div>
      <div className="relative bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          disablePictureInPicture
          controls={false}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => {
            setCurrentTime(event.currentTarget.currentTime)
            setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)
          }}
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration
            setDuration(Number.isFinite(value) ? value : 0)
          }}
          className="aspect-video w-full bg-black"
        />
        <div className="flex flex-wrap items-center gap-3 bg-[#101315] px-4 py-3 text-white">
          <button type="button" aria-label={playing ? 'Pausar' : 'Reproduzir'} onClick={() => {
            const video = videoRef.current
            if (!video) return
            if (video.paused) void video.play().catch(() => setPlayerMessage('Clique novamente em reproduzir para iniciar a transmissão.'))
            else video.pause()
          }} className="rounded-md p-2 hover:bg-white/10">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <span className="text-xs tabular-nums text-white/70">{clock(currentTime)}</span>
          <input aria-label="Posição da transmissão" type="range" min={0} max={duration || 0} step={1} value={Math.min(currentTime, duration || 0)} disabled={!duration} onChange={(event) => {
            const video = videoRef.current
            if (!video) return
            video.currentTime = Number(event.target.value)
            setCurrentTime(video.currentTime)
          }} className="min-w-0 flex-1 accent-[#e6b85c]" />
          <span className="text-xs tabular-nums text-white/70">{clock(duration)}</span>
          <button type="button" aria-label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => {
            const video = videoRef.current
            if (!video) return
            video.muted = !video.muted
            setMuted(video.muted)
          }} className="rounded-md p-2 hover:bg-white/10">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button type="button" aria-label="Tela cheia" onClick={() => {
            const video = videoRef.current
            if (video?.requestFullscreen) void video.requestFullscreen()
          }} className="rounded-md p-2 hover:bg-white/10"><Maximize size={18} /></button>
          <div className="relative">
            <button type="button" aria-label="Mais configurações do player" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((open) => !open)} className="rounded-md p-2 hover:bg-white/10">
              <MoreVertical size={19} />
            </button>
            {settingsOpen && (
              <div className="absolute bottom-12 right-0 z-40 w-[min(22rem,calc(100vw-2rem))] max-h-[min(75vh,34rem)] overflow-y-auto rounded-2xl border border-[#e6b85c]/20 bg-[#111516]/[.98] p-4 text-xs text-white shadow-[0_20px_60px_rgba(0,0,0,.65)] backdrop-blur-xl">
                <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="text-sm font-semibold text-white">Configurações do player</p>
                    <p className="mt-1 text-[11px] text-white/45">Personalize sua reprodução</p>
                  </div>
                  <span className="rounded-full border border-[#e6b85c]/25 bg-[#e6b85c]/10 px-2 py-1 text-[10px] font-medium text-[#e6b85c]">IB</span>
                </div>
                <div className="space-y-2.5">
                  <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                    <div className="mb-2 flex items-start gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><AudioLines size={16} /></span>
                      <div className="min-w-0 flex-1"><p className="font-semibold text-white">Áudio</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Selecionar idioma ou faixa disponível</p></div>
                    </div>
                    <select aria-label="Selecionar áudio" value={activeAudio ? String(activeAudio.id) : (audioTracks[0] ? String(audioTracks[0].id) : '')} onChange={(event) => changeAudio(event.target.value)} disabled={audioTracks.length < 2} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60 disabled:cursor-not-allowed disabled:opacity-70">
                      {audioTracks.length ? audioTracks.map((track,index)=><option key={track.id} value={String(track.id)}>{trackLabel(track,index)}</option>) : <option value="">Não disponível nesta fonte</option>}
                    </select>
                  </section>
                  <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                    <div className="mb-2 flex items-start gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Captions size={16} /></span>
                      <div className="min-w-0 flex-1"><p className="font-semibold text-white">Legendas</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Ativar, desativar e escolher idioma</p></div>
                    </div>
                    <select aria-label="Selecionar legendas" value={selectedTextId} onChange={(event) => changeText(event.target.value)} disabled={!textTracks.length} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60 disabled:cursor-not-allowed disabled:opacity-70">
                      <option value="">Desativadas</option>
                      {textTracks.map((track,index)=><option key={track.id} value={String(track.id)}>{trackLabel(track,index)}</option>)}
                      {!textTracks.length && <option value="" disabled>Não disponível nesta fonte</option>}
                    </select>
                  </section>
                  <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                    <div className="mb-2 flex items-start gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Monitor size={16} /></span>
                      <div className="min-w-0 flex-1"><p className="font-semibold text-white">Qualidade</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Automática ou resolução disponível</p></div>
                    </div>
                    <select aria-label="Selecionar qualidade" value={selectedQuality} onChange={(event)=>changeQuality(event.target.value)} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-white outline-none transition focus:border-[#e6b85c]/60">
                      <option value="auto">Automática (recomendado)</option>
                      {Array.from(new Map(qualityTracks.map((track)=>[track.height ?? track.id,track])).values()).map((track)=><option key={track.id} value={String(track.id)}>{track.height ? `${track.height}p` : `Faixa ${track.id}`}</option>)}
                    </select>
                  </section>
                  <section className="rounded-xl border border-white/[.08] bg-white/[.035] p-3">
                    <div className="mb-2 flex items-start gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e6b85c]/10 text-[#e6b85c]"><Gauge size={16} /></span>
                      <div className="min-w-0 flex-1"><p className="font-semibold text-white">Velocidade</p><p className="mt-0.5 text-[11px] leading-4 text-white/45">Ajustar ritmo da reprodução</p></div>
                    </div>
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
      <p role="status" className="px-5 py-3 text-xs text-white/45">{playerMessage}</p>
      {attemptIndex >= Math.max(1, sources.length) * 2 && (
        <div className="px-5 pb-3">
          <button type="button" onClick={() => setAttemptState({ channelId: channel.id, attempt: 0 })} className="rounded-lg border border-[#e6b85c]/30 px-4 py-2 text-xs text-[#e6b85c] hover:bg-[#e6b85c]/10">Tentar novamente</button>
        </div>
      )}
      <div className="flex justify-end px-5 pb-4">
        <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/[.06]">Fechar</button>
      </div>
    </div>
  )
}
