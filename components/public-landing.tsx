'use client'

import { ArrowRight, Clapperboard, Play, ShieldCheck, Sparkles, Tv2 } from 'lucide-react'

const highlights = [
  { title: 'Filmes', subtitle: 'Grandes histórias para descobrir', image: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=85' },
  { title: 'Séries', subtitle: 'Uma história puxa a outra', image: 'https://images.unsplash.com/photo-1524985069026-dd778a71c7b4?auto=format&fit=crop&w=900&q=85' },
  { title: 'Animes', subtitle: 'Universos que vão além', image: 'https://images.unsplash.com/photo-1578632767115-35165f4dcb38?auto=format&fit=crop&w=900&q=85' },
]

export function PublicLanding({ onLogin }: { onLogin: () => void }) {
  return (
    <main className="min-h-screen overflow-hidden bg-[#08090b] text-white">
      <div className="pointer-events-none fixed inset-0 opacity-[.12]" style={{ backgroundImage: 'radial-gradient(circle at 78% 12%, #f97316 0, transparent 28%), radial-gradient(circle at 8% 55%, #9a3412 0, transparent 25%)' }} />
      <header className="relative z-10 mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-10">
        <a href="#top" className="flex items-center gap-3" aria-label="IBSTREAMING início">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-700 shadow-lg shadow-orange-950/50"><Play size={18} fill="currentColor" /></span>
          <span className="text-lg font-black tracking-[.16em]">IB<span className="text-orange-400">STREAMING</span></span>
        </a>
        <button onClick={onLogin} className="rounded-full border border-white/20 px-5 py-2.5 text-xs font-bold tracking-[.12em] transition hover:border-orange-400 hover:bg-orange-500/10">ENTRAR <ArrowRight className="ml-2 inline" size={14} /></button>
      </header>

      <section id="top" className="relative mx-auto grid min-h-[650px] max-w-[1440px] items-center gap-10 px-5 pb-20 pt-10 sm:px-10 lg:grid-cols-[.92fr_1.08fr] lg:pb-28 lg:pt-4">
        <div className="relative z-10 max-w-2xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-orange-400/25 bg-orange-400/[.08] px-4 py-2 text-[10px] font-bold uppercase tracking-[.22em] text-orange-300"><Sparkles size={13} /> Seu entretenimento, elevado</div>
          <p className="mb-4 text-xs font-semibold uppercase tracking-[.32em] text-white/45">Histórias que ficam com você</p>
          <h1 className="text-5xl font-black leading-[.98] tracking-[-.055em] sm:text-6xl lg:text-[5.4rem]">Seu próximo mundo <span className="bg-gradient-to-r from-orange-300 via-orange-500 to-amber-200 bg-clip-text text-transparent">começa aqui.</span></h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-white/65 sm:text-lg">Filmes, séries e animes para transformar qualquer momento em uma boa história. Descubra uma experiência de streaming feita para você.</p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <button onClick={onLogin} className="group rounded-full bg-gradient-to-r from-orange-500 to-orange-600 px-7 py-4 text-sm font-extrabold tracking-[.08em] shadow-xl shadow-orange-950/50 transition hover:-translate-y-1 hover:from-orange-400 hover:to-orange-500">ENTRAR NO IBSTREAMING <ArrowRight className="ml-3 inline transition group-hover:translate-x-1" size={17} /></button>
            <a href="#universo" className="rounded-full border border-white/15 px-7 py-4 text-sm font-semibold text-white/75 transition hover:border-white/40 hover:text-white">Explorar experiência</a>
          </div>
          <div className="mt-12 flex flex-wrap gap-x-8 gap-y-4 border-t border-white/10 pt-7 text-xs text-white/50">
            <span className="flex items-center gap-2"><ShieldCheck size={16} className="text-orange-400" /> Acesso seguro</span>
            <span className="flex items-center gap-2"><Tv2 size={16} className="text-orange-400" /> Uma experiência em várias telas</span>
            <span className="flex items-center gap-2"><Clapperboard size={16} className="text-orange-400" /> Seu universo de histórias</span>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[760px]">
          <div className="absolute -inset-8 rounded-[3rem] bg-orange-600/15 blur-3xl" />
          <div className="relative overflow-hidden rounded-[2rem] border border-white/15 bg-[#17191c] shadow-2xl shadow-black/70">
            <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
            <div className="aspect-[1.12/1] bg-cover bg-center sm:aspect-[1.28/1]" style={{ backgroundImage: "url('/images/ibstreaming-hero.png')" }} />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/75 to-transparent p-7 sm:p-10">
              <p className="text-[10px] font-bold uppercase tracking-[.3em] text-orange-300">IBSTREAMING original experience</p>
              <p className="mt-2 max-w-md text-2xl font-bold leading-tight sm:text-3xl">Um universo de entretenimento, em um só lugar.</p>
            </div>
            <div className="absolute right-5 top-5 rounded-full border border-white/20 bg-black/35 px-4 py-2 text-[9px] font-bold tracking-[.2em] backdrop-blur">PLAY YOUR WAY</div>
          </div>
          <div className="absolute -bottom-6 -left-4 rounded-2xl border border-white/10 bg-[#17191c]/95 px-5 py-4 shadow-2xl backdrop-blur sm:-left-8">
            <div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-orange-500/15 text-orange-300"><Play size={15} fill="currentColor" /></span><div><p className="text-xs font-bold">Sua próxima história</p><p className="mt-1 text-[10px] text-white/45">Começa com um play.</p></div></div>
          </div>
        </div>
      </section>

      <section id="universo" className="relative border-t border-white/[.07] bg-[#0d0f12] px-5 py-20 sm:px-10 lg:py-24">
        <div className="mx-auto max-w-[1320px]">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-5">
            <div><p className="text-[10px] font-bold uppercase tracking-[.28em] text-orange-400">Explore possibilidades</p><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Histórias para cada momento.</h2></div>
            <p className="max-w-sm text-sm leading-6 text-white/45">Um espaço para descobrir novos mundos, revisitar favoritos e encontrar sua próxima paixão.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {highlights.map((item, index) => <article key={item.title} className="group relative min-h-[300px] overflow-hidden rounded-2xl border border-white/10 bg-[#17191c]">
              <div className="absolute inset-0 bg-cover bg-center transition duration-700 group-hover:scale-105" style={{ backgroundImage: `url('${item.image}')` }} />
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/5" />
              <div className="absolute inset-x-0 bottom-0 p-7"><p className="text-[10px] font-bold uppercase tracking-[.25em] text-orange-300">0{index + 1} / IBSTREAMING</p><h3 className="mt-2 text-2xl font-bold">{item.title}</h3><p className="mt-1 text-sm text-white/60">{item.subtitle}</p></div>
            </article>)}
          </div>
          <div className="mt-14 flex flex-col items-center rounded-3xl border border-orange-400/20 bg-gradient-to-br from-orange-500/10 via-[#17191c] to-[#17191c] px-6 py-12 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[.28em] text-orange-300">A sua sessão está à espera</p>
            <h2 className="mt-3 text-3xl font-bold sm:text-4xl">Pronto para dar o play?</h2>
            <p className="mt-3 max-w-lg text-sm leading-6 text-white/55">Entre na sua conta e continue sua jornada no IBSTREAMING.</p>
            <button onClick={onLogin} className="mt-7 rounded-full bg-orange-500 px-8 py-4 text-sm font-extrabold tracking-[.08em] transition hover:bg-orange-400">ENTRAR NA MINHA CONTA <ArrowRight className="ml-2 inline" size={16} /></button>
          </div>
        </div>
      </section>
      <footer className="relative flex flex-col items-center justify-between gap-3 px-6 py-8 text-center text-[10px] tracking-[.12em] text-white/35 sm:flex-row sm:px-10">
        <span className="font-bold tracking-[.2em] text-white/60">IBSTREAMING</span><span>© 2026 IBSTREAMING. SEU ENTRETENIMENTO, DO SEU JEITO.</span>
      </footer>
    </main>
  )
}
