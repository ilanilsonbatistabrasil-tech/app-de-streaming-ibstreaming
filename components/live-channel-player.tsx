'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'

type Channel = { id: string; name: string; kids: boolean; stream_url: string | null }

type Track = {
  id: number
  language?: string
  label?: string | null
  active?: boolean
}

type ShakaPlayer = {
  configure: (config: Record<string, unknown>) => boolean
  load: (uri: string) => Promise<void>
  destroy: () => Promise<void>
  getAudioTracks: () => Track[]
  selectAudioTrack: (track: Track) => void
  getTextTracks: () => Track[]
  selectTextTrack: (track: Track) => void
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
  const [selectedTextId, setSelectedTextId] = useState('')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const source = channel.stream_url
  const officialEmbed = isOfficialEmbedUrl(source)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !source || officialEmbed) return
    const activeVideo = video
    const activeSource = source

    let cancelled = false
    let activePlayer: ShakaPlayer | null = null
    const progressive = /\.(mp4|m4v|webm|ogv)(?:$|[?#])/i.test(activeSource)

    setPlayerMessage('Preparando transmissão…')
    setAudioTracks([])
    setTextTracks([])
    setSelectedTextId('')
    userSelectedTextRef.current = false

    const refreshTracks = () => {
      if (!activePlayer || cancelled) return
      const nextAudio = activePlayer.getAudioTracks()
      const nextText = activePlayer.getTextTracks()
      setAudioTracks(nextAudio)
      setTextTracks(nextText)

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
      if (!cancelled) setPlayerMessage('Falha na transmissão. Verifique a fonte, o formato, o CORS e as permissões do provedor.')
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
          streaming: { bufferingGoal: 30, rebufferingGoal: 2 },
        })

        await activePlayer.load(activeSource)
        if (cancelled) return
        activePlayer.setTextTrackVisibility(false)
        refreshTracks()
        setPlayerMessage('Transmissão pronta. Clique em reproduzir.')
      } catch (error) {
        console.error('[IBStreaming live] Não foi possível iniciar:', error)
        if (!cancelled) setPlayerMessage('Não foi possível iniciar este canal. Confira o endereço, o formato e as permissões da transmissão.')
      }
    }

    activeVideo.onerror = () => {
      if (!cancelled) setPlayerMessage('O navegador não conseguiu abrir esta transmissão. Verifique o endereço, o formato e o CORS.')
    }

    void start()

    return () => {
      cancelled = true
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
  }, [channel.id, source, officialEmbed])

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
        </div>
      </div>
      {(audioTracks.length > 0 || textTracks.length > 0) && (
        <div className="flex flex-wrap gap-4 border-t border-white/[.08] px-5 py-3">
          {audioTracks.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-white/60">
              Áudio
              <select value={activeAudio ? String(activeAudio.id) : String(audioTracks[0].id)} onChange={(event) => changeAudio(event.target.value)} disabled={audioTracks.length < 2} aria-label="Selecionar faixa de áudio" className="max-w-48 rounded-md border border-white/10 bg-[#171b1d] px-2 py-1.5 text-xs text-white disabled:cursor-default disabled:opacity-80">
                {audioTracks.map((track, index) => <option key={track.id} value={String(track.id)}>{trackLabel(track, index)}</option>)}
              </select>
            </label>
          )}
          {textTracks.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-white/60">
              Legendas
              <select value={selectedTextId} onChange={(event) => changeText(event.target.value)} className="max-w-48 rounded-md border border-white/10 bg-[#171b1d] px-2 py-1.5 text-xs text-white">
                <option value="">Desativadas</option>
                {textTracks.map((track, index) => <option key={track.id} value={String(track.id)}>{trackLabel(track, index)}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      <p role="status" className="px-5 py-3 text-xs text-white/45">{playerMessage}</p>
      <div className="flex justify-end px-5 pb-4">
        <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/[.06]">Fechar</button>
      </div>
    </div>
  )
}
