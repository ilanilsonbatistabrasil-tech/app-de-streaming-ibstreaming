import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type PlaylistTitle = { id: number; title: string; type: string; genre: string; year: number }

function clean(value: string | null | undefined) {
  return (value ?? '').replace(/[\r\n"]/g, ' ').trim()
}

function categoryFor(type: string, genre: string) {
  const kind = type.toLowerCase()
  const label = kind === 'serie' || kind === 'series' ? 'Séries'
    : kind === 'anime' ? 'Anime'
    : kind === 'documentario' || kind === 'documentary' ? 'Documentários'
    : 'Filmes'
  return genre ? label + ' / ' + clean(genre) : label
}

function extinf(id: string, name: string, group: string, logo?: string | null) {
  const logoAttribute = logo ? ' tvg-logo="' + clean(logo) + '"' : ''
  return '#EXTINF:-1 tvg-id="' + clean(id) + '" tvg-name="' + clean(name) + '"' + logoAttribute
    + ' group-title="' + clean(group) + '",' + clean(name)
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const expectedToken = process.env.IB_PLAYLIST_TOKEN
  const suppliedToken = url.searchParams.get('token')
  let authorized = false

  if (expectedToken && suppliedToken) {
    const expectedBytes = Buffer.from(expectedToken)
    const suppliedBytes = Buffer.from(suppliedToken)
    if (expectedBytes.length === suppliedBytes.length) {
      const { timingSafeEqual } = await import('node:crypto')
      authorized = timingSafeEqual(expectedBytes, suppliedBytes)
    }
  }

  if (!authorized) {
    const sessionClient = await createClient()
    const { data: { user } } = await sessionClient.auth.getUser()
    if (user) {
      const { data: account } = await sessionClient.from('accounts').select('role').eq('id', user.id).maybeSingle()
      authorized = account?.role === 'admin'
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Acesso não autorizado à playlist.' }, { status: 401 })
  }

  const supabase = await createClient()
  const today = new Date().toISOString().slice(0, 10)
  const [titlesResult, mediaResult, rightsResult, metadataResult, channelsResult] = await Promise.all([
    supabase.from('titles').select('id,title,type,genre,year').order('title'),
    supabase.from('title_media').select('title_id,video_url'),
    supabase.from('title_rights').select('title_id,regions,starts_on,ends_on'),
    supabase.from('title_catalog_metadata').select('title_id,poster_url'),
    supabase.from('channels').select('id,name,stream_url').order('name'),
  ])

  const failure = [titlesResult, mediaResult, rightsResult, metadataResult, channelsResult].find((result) => result.error)
  if (failure?.error) {
    return NextResponse.json({ error: 'Não foi possível montar a playlist. Verifique as tabelas e permissões do catálogo.' }, { status: 500 })
  }

  const titles = (titlesResult.data ?? []) as PlaylistTitle[]
  const media = new Map<number, string>((mediaResult.data ?? []).map((item) => [item.title_id, item.video_url] as const))
  const rights = new Map<number, { regions: string[]; starts_on: string; ends_on: string }>((rightsResult.data ?? []).map((item) => [item.title_id, item] as const))
  const metadata = new Map<number, string | null>((metadataResult.data ?? []).map((item) => [item.title_id, item.poster_url] as const))
  const lines = ['#EXTM3U', '#PLAYLIST:IBSTREAMING']

  for (const title of titles) {
    const videoUrl = media.get(title.id)
    const right = rights.get(title.id)
    const regions = Array.isArray(right?.regions) ? right.regions : []
    const validInBrazil = regions.includes('BR') && Boolean(right?.starts_on && right.starts_on <= today)
      && Boolean(right?.ends_on && right.ends_on >= today)
    if (!videoUrl || !validInBrazil) continue
    lines.push(extinf('ibstreaming-' + title.id, title.title, categoryFor(title.type, title.genre), metadata.get(title.id)))
    lines.push(videoUrl)
  }

  for (const channel of channelsResult.data ?? []) {
    if (!channel.stream_url) continue
    lines.push(extinf('ibstreaming-channel-' + channel.id, channel.name, 'TV ao vivo'))
    lines.push(channel.stream_url)
  }

  return new NextResponse('\uFEFF' + lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'application/x-mpegURL; charset=utf-8',
      'Content-Disposition': 'inline; filename="IBSTREAMING.m3u"',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
