'use client'

import { useState } from 'react'
import { ArrowLeft, Layers3, ListFilter, ShieldCheck } from 'lucide-react'

export type CatalogSource = { type: string; addonId: string; catalogId: string }
export type CatalogFolder = {
  id: string
  title: string
  hideTitle: boolean
  tileShape: 'LANDSCAPE' | 'POSTER'
  coverImageUrl: string
  catalogSources: CatalogSource[]
  focusGifEnabled: boolean
}
export type CatalogCollection = {
  id: string
  title: string
  folders: CatalogFolder[]
  pinToTop: boolean
  viewMode: string
  showAllTab: boolean
  focusGlowEnabled: boolean
}

export function CatalogCollections({ collections }: { collections: CatalogCollection[] }) {
  const [activeCollectionId, setActiveCollectionId] = useState(collections[0]?.id ?? '')
  const [activeFolder, setActiveFolder] = useState<CatalogFolder | null>(null)
  const activeCollection = collections.find((item) => item.id === activeCollectionId) ?? collections[0]

  if (!activeCollection) return null

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-8 pt-8 sm:px-8 lg:px-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#e6b85c]">IBSTREAMING • Coleções</p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">Descubra do seu jeito</h2>
          <p className="mt-1 text-xs text-white/40">Plataformas, novidades, franquias e gêneros em um só lugar.</p>
        </div>
        <span className="rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-white/45">{collections.reduce((sum, item) => sum + item.folders.length, 0)} coleções e pastas</span>
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Categorias de coleções">
        {collections.map((collection) => (
          <button key={collection.id} type="button" role="tab" aria-selected={activeCollection.id === collection.id}
            onClick={() => { setActiveCollectionId(collection.id); setActiveFolder(null) }}
            className={`shrink-0 rounded-full border px-4 py-2.5 text-xs font-medium transition ${activeCollection.id === collection.id ? 'border-[#e6b85c]/45 bg-[#e6b85c]/10 text-[#f0ce82]' : 'border-white/[.08] bg-white/[.02] text-white/55 hover:border-white/20 hover:text-white'}`}>
            {collection.title}
          </button>
        ))}
      </div>

      {activeFolder ? (
        <div className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#101315]">
          <div className="relative min-h-48 overflow-hidden sm:min-h-56">
            <img src={activeFolder.coverImageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-35" loading="lazy" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#080a0c] via-[#080a0c]/80 to-[#080a0c]/30" />
            <div className="relative flex min-h-48 flex-col items-start justify-end p-5 sm:min-h-56 sm:p-7">
              <button type="button" onClick={() => setActiveFolder(null)} className="mb-5 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-xs text-white/75 hover:bg-white/10"><ArrowLeft size={14} />Voltar às coleções</button>
              <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#e6b85c]">{activeCollection.title}</p>
              <h3 className="mt-1 text-3xl font-semibold text-white">{activeFolder.title}</h3>
            </div>
          </div>
          <div className="p-5 sm:p-7">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80"><Layers3 size={16} className="text-[#e6b85c]" />Fontes de catálogo cadastradas</div>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-white/45">Estas fontes identificam listas de metadados (nomes, capas e informações dos títulos). Elas não fornecem, por si só, vídeos nem autorização de reprodução.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {activeFolder.catalogSources.map((source, index) => (
                <div key={source.catalogId + '-' + index} className="rounded-xl border border-white/[.08] bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-white">{source.type === 'movie' ? 'Filmes' : source.type === 'series' ? 'Séries' : source.type === 'anime' ? 'Anime' : source.type}</span><span className="rounded-full border border-[#e6b85c]/20 bg-[#e6b85c]/[.06] px-2 py-1 text-[9px] text-[#e6b85c]">Metadados</span></div>
                  <p className="mt-2 break-all font-mono text-[11px] text-white/55">{source.catalogId}</p>
                  <p className="mt-1 break-all text-[10px] text-white/30">Addon: {source.addonId}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[.04] p-4">
              <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#e6b85c]" />
              <div><p className="text-xs font-semibold text-white/80">Conector de metadados pendente</p><p className="mt-1 text-[11px] leading-5 text-white/45">A estrutura foi importada. Para carregar os títulos automaticamente, o serviço AIO Metadata precisa estar acessível e ter sua URL oficial configurada. Nenhum link de vídeo foi criado ou ativado.</p></div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {activeCollection.folders.map((folder) => (
            <button key={folder.id} type="button" onClick={() => setActiveFolder(folder)} className={`group relative isolate overflow-hidden rounded-xl border border-white/[.08] bg-[#111416] text-left transition duration-300 hover:-translate-y-1 hover:border-[#e6b85c]/40 hover:shadow-[0_14px_38px_rgba(0,0,0,.35)] ${folder.tileShape === 'POSTER' ? 'aspect-[.82]' : 'aspect-[1.55]'}`}>
              <img src={folder.coverImageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/15 to-black/10" />
              <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                <span className="text-sm font-semibold text-white drop-shadow">{folder.title}</span>
                <span className="mt-1 block text-[10px] text-white/55">{folder.catalogSources.length} fonte(s) de metadados</span>
              </div>
              <span className="absolute right-2 top-2 rounded-full border border-white/15 bg-black/45 px-2 py-1 text-[9px] text-white/75 backdrop-blur">Explorar</span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-5 flex items-center gap-2 text-[10px] text-white/30"><ListFilter size={13} />As pastas e identificadores foram importados da configuração fornecida.</div>
    </section>
  )
}
