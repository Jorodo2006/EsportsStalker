// Las recomendaciones y las noticias de fútbol con el aspecto del baloncesto (desde el 30-12-2026, decisión de Hugo): la tarjeta pequeña de
// cada recomendación (como PickCard small y MmaPickCard), la más fiable en grande (las clases de pick-hero.css, como TopPick de BasketPicks.tsx) y
// la cabecera de cada partido en Noticias (las clases bk-nh de basket/moderno.css, como NewsHead). Los colores son los de las tarjetas de la
// lista (sideColors de football-colors.ts): el local a la izquierda y, si se parecen, cambia el visitante. Con el color claro de un equipo
// (blanco, amarillo, celeste), la letra va oscura (claro, en futbol-picks.css); con los dos equipos a la vez, el claro se oscurece, porque
// la letra pasa por encima de los dos
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { sideColors, type SideColor } from '@/lib/football-colors';
import { ownCrest } from '@/lib/img';
import type { PlanPick } from '@/lib/plan';
import type { FootballPick, FootballTeam } from '@/lib/types';
import { verdictOf } from '@/lib/value';
import { BookTag } from './BookIcon';
import { PickOdd, p0, signed } from './PickParts';
import { SaveStar } from './SavedPicks';
import { ValueChip } from './TennisPicks';
import { ReliabilityMeter } from './ValuePanel';
import '@/views/basket/moderno.css';
import './pick-hero.css';
import './futbol-picks.css';

type Teams = { home: FootballTeam; away: FootballTeam };
type Side = 'a' | 'b';
// a es el local y b el visitante (picks.js); las del partido entero no son de ninguno
const sideOf = (p: FootballPick): Side | null => p.side ?? p.who ?? null;
const teamOf = (m: Teams, s: Side) => (s === 'a' ? m.home : m.away);
const shortOf = (t: FootballTeam) => t.short || t.name;
// Con los dos equipos a la vez la letra es blanca: un color claro se oscurece
const pairBg = (c: SideColor) => (c.dark ? `color-mix(in srgb, ${c.bg} 40%, #10151f)` : c.bg);
// y su escudo va como sobre un fondo oscuro
const pairOn = (c: SideColor): SideColor => (c.dark ? { ...c, dark: false } : c);

// Escudos del mismo color que el fondo de su equipo: van en blanco (los de LeagueCard.tsx)
const WHITE_CREST = new Set(['133', '2950']);
// El escudo, de nuestro servidor; sobre un fondo oscuro, su versión para fondo oscuro (si ESPN no la tiene, el servidor da la normal).
// on: el color sobre el que va; null, sobre la página. Sin escudo, las siglas; el gigante de fondo (ghost), nada
function Escudo({ t, on, px, className, ghost, lazy = true }: { t: FootballTeam; on: SideColor | null; px: 64 | 96 | 160 | 320; className?: string; ghost?: boolean; lazy?: boolean }) {
  const logo = on?.dark ? t.logo : t.logo?.replace('/500/', '/500-dark/');
  const [broken, setBroken] = useState<string | null>(null);
  if (!logo || broken === logo) return ghost ? null : <i className={cn('fp-ini', className)} aria-hidden>{(t.abbr || shortOf(t)).slice(0, 3).toUpperCase()}</i>;
  return <img className={cn(className, on && !on.dark && WHITE_CREST.has(t.id) && 'fp-blanco')} src={ownCrest(logo, px, true) ?? logo} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => setBroken(logo)} />;
}

// La tarjeta pequeña, para las listas por riesgo: arriba, del color de su equipo y con su escudo (las del partido entero, mitad y mitad),
// quién y la apuesta; debajo, probabilidad, valor y la cuota, y el porqué. onOpen: abre el partido (en la pantalla Recomendaciones);
// context: lo que va bajo el nombre (la hora y el rival); tools: el botón de volver a leer; note: la noticia de su jugador
export function FootballPickCard({ m, p, onAdd, onOpen, context, tools, save, note }: {
  m: Teams; p: FootballPick; onAdd: () => void; onOpen?: () => void; context?: ReactNode; tools?: ReactNode; save?: PlanPick; note?: ReactNode;
}) {
  const C = sideColors(m.home, m.away), s = sideOf(p), c = s ? C[s] : null, good = verdictOf(p.ev, p.rel.score) === 'BET';
  const style: CSSProperties = c ? { background: c.bg } : { background: `linear-gradient(90deg, ${pairBg(C.a)} 50%, ${pairBg(C.b)} 50%)` };
  const head = <>
    {s && c && <span aria-hidden className="fp-gig"><Escudo t={teamOf(m, s)} on={c} px={320} ghost /></span>}
    <span className="fp-esc">{s ? <Escudo t={teamOf(m, s)} on={c} px={160} /> : <><Escudo t={m.home} on={pairOn(C.a)} px={96} /><Escudo t={m.away} on={pairOn(C.b)} px={96} /></>}</span>
    <span className="fp-txt">
      <span className="block min-w-0">
        <span className="fp-nom">{s ? teamOf(m, s).name : `${shortOf(m.home)} - ${shortOf(m.away)}`}</span>
        <span className="fp-ctx">{context ?? p.market}</span>
      </span>
      <span className="fp-tit">{p.title}</span>
    </span>
  </>;
  const cls = cn('fp-cab', !s && 'fp-par', c?.dark && 'claro');
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl bg-surface" title={`${p.market}: ${p.selection}. Modelo ${p0(p.pModel)}, casa ${p0(p.pMarket)}`}>
      {onOpen
        ? <button type="button" onClick={onOpen} aria-label={`${p.title}: abrir el partido`} className={cls} style={style}>{head}</button>
        : <div className={cls} style={style}>{head}</div>}
      <div className="flex items-center gap-1.5 px-3 pt-2">
        <span className="flex flex-1 items-center gap-2.5 whitespace-nowrap tnum">
          <span title="Probabilidad: lo a menudo que debería salir, según el modelo mezclado con la casa"><span className="block text-[15px] font-bold leading-5 text-zinc-50">{p0(p.p)}</span><span className="block text-[11px] leading-3 text-zinc-500">prob.</span></span>
          <span title="Valor esperado por cada euro apostado con esta probabilidad y esta cuota"><span className={cn('block text-[15px] font-semibold leading-5', good ? 'text-emerald-400' : p.ev > 0 ? 'text-zinc-200' : 'text-zinc-500')}>{signed(p.ev)}</span><span className="block text-[11px] leading-3 text-zinc-500">valor</span></span>
        </span>
        {tools}
        <PickOdd price={p.price} book={p.book} fair={p.fair} onAdd={onAdd} quiet={!good} />
        {save && <SaveStar pick={save} />}
      </div>
      <div className="flex flex-col gap-1 px-3 pb-2.5 pt-1.5 text-xs leading-4">
        <p className="truncate text-zinc-400" title={p.why}>{p.rel.label && <span className="text-zinc-300">Fiabilidad {p.rel.label.toLowerCase()} · </span>}{p.why}</p>
        {note}
      </div>
    </div>
  );
}

// La más fiable, en grande: el color de su equipo, su escudo gigante y entero de fondo y el escudo grande (en las del partido, los dos
// equipos fundidos, como en la cabecera de Noticias). Debajo, lo que hay que leer con calma: fiabilidad, cuota justa y valor. onOpen: abre el
// partido (pantalla Recomendaciones); sub: el partido y la hora; tools: volver a leer; below: por qué sale y la noticia
export function FootballTopPick({ m, p, sub, onOpen, onAdd, save, tools, below }: {
  m: Teams; p: FootballPick; sub?: ReactNode; onOpen?: () => void; onAdd: () => void; save?: PlanPick; tools?: ReactNode; below?: ReactNode;
}) {
  const C = sideColors(m.home, m.away), s = sideOf(p), c = s ? C[s] : null, pair = !s;
  const giant = (t: FootballTeam, on: SideColor, side: 'l' | 'r') => (
    <span className={cn('ph-gig', side)} style={{ '--r': 1, aspectRatio: 1, opacity: 0.18 } as CSSProperties}><span><Escudo t={t} on={on} px={320} ghost className="fp-gig-img" /></span></span>
  );
  const txt = <>
    <span className="ph-cara"><span className="esc">{s ? <span><Escudo t={teamOf(m, s)} on={c} px={320} lazy={false} className="fp-esc-img" /></span> : <><span><Escudo t={m.home} on={pairOn(C.a)} px={160} lazy={false} className="fp-esc-img" /></span><span><Escudo t={m.away} on={pairOn(C.b)} px={160} lazy={false} className="fp-esc-img" /></span></>}</span></span>
    <span className="ph-txt">
      <span className="ph-tit font-score">{p.title}</span>
      <span className="ph-sub">{sub}{p.why}</span>
      {onOpen && <span className="ph-ver">Pulsa para ver el partido<ChevronRight size={14} className="shrink-0" /></span>}
    </span>
  </>;
  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className={cn('ph', pair && 'ph-par')}>
        <div className={cn('ph-caja', c?.dark && 'fp-claro')}>
          <span aria-hidden className="ph-fondo" style={{ background: c ? c.bg : pairBg(C.b) }}>
            {pair && <span className="ph-lado" style={{ background: pairBg(C.a) }} />}
            {pair ? <>{giant(m.home, pairOn(C.a), 'l')}{giant(m.away, pairOn(C.b), 'r')}</> : s && c && giant(teamOf(m, s), c, 'r')}
          </span>
          {onOpen ? <button type="button" onClick={onOpen} title={`${p.market}: ${p.selection}`} className="ph-abre">{txt}</button> : <div className="ph-abre fp-quieto">{txt}</div>}
          <div className="ph-base">
            <span className="ph-prob font-score" title={`Modelo ${p0(p.pModel)}, casa ${p0(p.pMarket)}, modelo + casa ${p0(p.p)}`}><b>{p0(p.p)}</b><small>Probabilidad</small></span>
            <button type="button" onClick={onAdd} title="Añadir al cupón" className="ph-cap font-score">
              <span className="ph-cuota"><Plus size={15} />{odd(p.price)}</span>
              <BookTag name={p.book} size={11} className="ph-casa" />
            </button>
          </div>
          {save && <SaveStar pick={save} className="ph-fav" />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1">
        <div className="min-w-44 flex-1 sm:max-w-64">
          <div className="mb-1 flex justify-between font-score text-nota font-semibold text-zinc-400"><span>Fiabilidad del cálculo</span><span>{p.rel.label}</span></div>
          <ReliabilityMeter rel={p.rel} />
        </div>
        <span className="text-fila text-zinc-400">Justa <span className="tnum text-zinc-200">{odd(p.fair)}</span></span>
        <ValueChip pick={p} />
        {tools && <span className="ml-auto">{tools}</span>}
      </div>
      {below}
    </div>
  );
}

// La cabecera de cada partido en Noticias: los colores de los dos equipos fundidos, sus escudos (y en grande y apagados de fondo), los
// nombres y, en medio, la hora o el resultado
export function FootballNewsHead({ m, middle }: { m: Teams; middle: string }) {
  const C = sideColors(m.home, m.away);
  const giant = (t: FootballTeam, on: SideColor, side: 'l' | 'r') => (
    <span className={cn('bk-nh-gig', side)} style={{ opacity: 0.18 }}><span><Escudo t={t} on={on} px={320} ghost className="fp-gig-img" /></span></span>
  );
  const team = (t: FootballTeam, on: SideColor, side: 'l' | 'r') => (
    <span className={cn('bk-nh-eq', side)}>
      <span className="bk-nh-esc"><Escudo t={t} on={on} px={96} className="fp-esc-img" /></span>
      <span className="bk-nh-nom">{shortOf(t)}</span>
    </span>
  );
  return (
    <div className="bk-nh-caja">
      <h3 className="bk-nh" style={{ background: pairBg(C.b) }} aria-label={`${m.home.name} contra ${m.away.name}, ${middle}`}>
        <span aria-hidden className="bk-nh-fondo">
          <span className="bk-nh-lado" style={{ background: pairBg(C.a) }} />
          {giant(m.home, pairOn(C.a), 'l')}{giant(m.away, pairOn(C.b), 'r')}
        </span>
        {team(m.home, pairOn(C.a), 'l')}
        <span className="bk-nh-hora">{middle}</span>
        {team(m.away, pairOn(C.b), 'r')}
      </h3>
    </div>
  );
}
