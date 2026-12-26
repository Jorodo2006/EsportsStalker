// Las tarjetas de una recomendación de baloncesto: la grande y la normal. Las usan «Las mejores» (TopPicks.tsx) y «Todas» (AllPicks.tsx), y sus
// piezas, las de compañeros de una baja (Absences.tsx)
import { useState, type ReactNode } from 'react';
import { Check, Plus } from 'lucide-react';
import { VALUE_MARK, canGreen, isShaky, relNote, valueAt } from '@/lib/basket-all';
import { HIGH_TEXT, isAgainst, isGood, isHigh } from '@/lib/basket-best';
import { injuryEs } from '@/lib/basket-labels';
import { teamLabel } from '@/lib/basket-list';
import { BASKET_MARKETS, fmtLine } from '@/lib/basket-model';
import { farAbove, farNote, isApart, type BasketPick } from '@/lib/basket-picks';
import { POINT_PERIODS } from '@/lib/basket-teams';
import { cn, decimal, odd } from '@/lib/format';
import { sized } from '@/lib/img';
import { inPeriod } from '@/lib/period-text';
import type { BasketGame, BasketSide } from '@/lib/types';
import { APART_LABEL, SIDE_LABEL } from '@/lib/value';
import { Rise } from '@/views/football/stats/shared';
import { Logo, Reveal, needsPlate } from '../shared';
import type { Colors } from './parts';

const pct = (v: number) => `${decimal(v * 100, 1)} %`;
const dark = (c: string) => `color-mix(in srgb, ${c} 62%, #000)`;
export const signed = (ev: number) => `${ev > 0 ? '+' : ev < 0 ? '−' : ''}${pct(Math.abs(ev))}`;

// Cómo se lee cada una: de quién es, la línea y qué cuenta
export function wordsOf(p: BasketPick) {
  const g = p.game, side = p.who ? (p.who.teamId === g.home.id ? 'home' : 'away') : p.pointKind === 'home' || p.pointKind === 'away' ? p.pointKind : null;
  const per = p.period && p.period !== 'game' ? POINT_PERIODS.find(x => x.id === p.period)?.label : undefined;
  return {
    side, name: p.who?.name ?? (side ? teamLabel(g, g[side]) : 'Total del partido'), team: p.who && side ? teamLabel(g, g[side]) : side ? 'Puntos del equipo' : 'Puntos de los dos',
    line: `${SIDE_LABEL[p.side]} de`, what: p.marketKey ? BASKET_MARKETS[p.marketKey].label.toLowerCase() : 'puntos',
    when: per ? inPeriod(per) : '' // de un cuarto o una mitad: se lee igual de grande que la estadística
  };
}

export const Crest = ({ game, team, className }: { game: BasketGame; team: BasketSide; className?: string }) => (
  <span className={cn('grid shrink-0 place-items-center', needsPlate(game, team) && 'rounded-2xl bg-[#e8eef6] text-[#121215]', className)}><Logo team={team} px={150} className={needsPlate(game, team) ? 'h-[80%] w-[80%]' : 'h-full w-full'} /></span>
);
// La foto del jugador, apoyada abajo; sin ella, o en las de puntos, el escudo (los dos en el total)
function Figure({ p, big }: { p: BasketPick; big?: boolean }) {
  const [broken, setBroken] = useState(false), g = p.game, { side } = wordsOf(p), box = big ? 'h-[104px] w-[104px] sm:h-[150px] sm:w-[150px]' : 'h-[92px] w-[92px]';
  if (p.who?.headshot && !broken) return <img src={sized(p.who.headshot, big ? 380 : 220)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={cn('bk-bote w-auto max-w-none object-contain object-bottom', big ? 'h-[150px] sm:h-[230px]' : 'h-[122px]')} />;
  if (side) return <span className="bk-bote block"><Crest game={g} team={g[side]} className={box} /></span>;
  return <span className="bk-bote flex items-center gap-2"><Crest game={g} team={g.away} className={big ? 'h-16 w-16 sm:h-28 sm:w-28' : 'h-[52px] w-[52px]'} /><Crest game={g} team={g.home} className={big ? 'h-16 w-16 sm:h-28 sm:w-28' : 'h-[52px] w-[52px]'} /></span>;
}
export const Ghost = ({ team, right }: { team: BasketSide; right?: boolean }) => (
  <span aria-hidden className={cn('absolute top-1/2 h-[440px] w-[440px] -translate-y-1/2 opacity-[.16]', right ? '-right-[130px]' : '-left-[130px]')}><Logo team={team} px={260} ghost className="h-full w-full" /></span>
);
// En duda o lesionado, según el parte o las noticias. Las bajas no llegan aquí
function Doubt({ p }: { p: BasketPick }) {
  const text = !p.who ? null : p.injury && !/active/i.test(p.injury) ? injuryEs(p.injury).replace(/^Duda$/, 'En duda') : p.newsNote;
  return text ? <span className="inline-block rounded-md bg-amber-300 px-1.5 text-[13px] font-bold leading-[22px] text-[#1d1405]">{text}</span> : null;
}

// La probabilidad con la que se calcula el valor (el modelo mezclado con las casas), nunca la del modelo solo
export function YesNo({ p, color }: { p: BasketPick; color: string }) {
  const cell = 'flex items-center whitespace-nowrap text-[17px] font-bold tnum';
  return (
    <div>
      <div role="img" aria-label={`Modelo + casas: sí ${pct(p.p)}, no ${pct(1 - p.p)}`} className="flex h-9 gap-[3px]">
        <div className={cn(cell, 'bk-sx min-w-[100px] origin-left rounded-l-md pl-3 text-[#101014]')} style={{ width: `${p.p * 100}%`, background: color, animationDelay: '.7s' }}>Sí {pct(p.p)}</div>
        <div className="@container flex min-w-0 flex-1 rounded-r-md bg-zinc-800"><span className={cn(cell, 'hidden flex-1 justify-end pr-3 text-zinc-100 @[106px]:flex')}>No {pct(1 - p.p)}</span></div>
      </div>
      <div className="mt-1.5 flex justify-between gap-3 text-[13px] text-zinc-400"><span>Modelo + casas</span><span className="tnum">Cuota justa {odd(p.fair)}</span></div>
    </div>
  );
}

export function Last10({ p, color, big }: { p: BasketPick; color: string; big?: boolean }) {
  const l = p.last10;
  // Las de puntos no llevan partidos sueltos: lo que espera el modelo
  if (!l?.n) return <Stat title="Proyección" big={big}><p className="text-sm leading-5 text-zinc-300">{p.why.replace(/^Proyecta /, '')}</p></Stat>;
  return (
    <Stat title={l.n < 10 ? `Últimos ${l.n}` : 'Últimos 10'} value={`${l.won}/${l.n}`} big={big}>
      <div role="img" aria-label={`Lo consiguió en ${l.won} de sus últimos ${l.n} partidos`} className="flex gap-1">
        {Array.from({ length: l.n }, (_, i) => <span key={i} className={cn('st-up min-w-0 flex-1 rounded-[4px]', big ? 'h-9' : 'h-6', i >= l.won && 'border-2 border-zinc-600')} style={{ background: i < l.won ? color : undefined, animationDelay: `${0.8 + i * 0.05}s` }} />)}
      </div>
      {!big && p.mu != null && <p className="mt-1.5 text-[13px] leading-4 text-zinc-400 tnum">Proyecta {decimal(p.mu, 1)}</p>}
      {big && !!p.season?.n && <p className="mt-2 text-sm text-zinc-400 tnum">{p.season.won} de {p.season.n} esta temporada</p>}
    </Stat>
  );
}
// La marca es el mínimo para que salga a cuenta (+2 %, VALUE_MARK de lib/basket-all.ts): sólo de ahí en adelante es verde, y
// nunca si por fiabilidad no se recomendaría (canGreen)
export function Value({ p, big }: { p: BasketPick; big?: boolean }) {
  const at = valueAt(p.ev), good = isGood(p), green = canGreen(p);
  return (
    <Stat title={big ? 'Valor esperado' : 'Valor'} value={signed(p.ev)} tone={good ? 'text-emerald-400' : undefined} big={big}>
      <div role="img" aria-label={`Valor esperado ${signed(p.ev)}, hace falta +2 %`} title="Lo que se ganaría o perdería de media por euro si la probabilidad fuera ésta. No es una promesa" className="relative h-[26px]">
        <span className="absolute left-0 top-2 h-2.5 rounded-l-[5px] bg-zinc-700" style={{ width: `calc(${VALUE_MARK}% - 1px)` }} /><span className="absolute right-0 top-2 h-2.5 rounded-r-[5px]" style={{ width: `calc(${100 - VALUE_MARK}% - 1px)`, background: green ? '#2f8a5b' : '#3f3f46' }} />
        <span className="absolute top-[5px] -ml-px h-4 w-0.5 bg-zinc-300" style={{ left: `${VALUE_MARK}%` }} />
        <span className="st-pop absolute top-0 -ml-[5px] h-[26px] w-2.5 rounded-[5px] bg-white ring-[3px] ring-surface" style={{ left: `${at}%`, animationDelay: '1.1s' }} />
      </div>
      <div aria-hidden className={cn('relative h-4 leading-4 text-zinc-400', big ? 'mt-1 text-sm' : 'text-xs')}><span className="absolute -translate-x-1/2 whitespace-nowrap tnum" style={{ left: `${VALUE_MARK}%` }}>+2 %</span></div>
    </Stat>
  );
}
const Stat = ({ title, value, tone, big, children }: { title: string; value?: ReactNode; tone?: string; big?: boolean; children: ReactNode }) => (
  <div className="min-w-0">
    <div className={cn('flex items-baseline justify-between gap-2', big ? 'mb-3' : 'mb-2')}><span className={cn('min-w-0 truncate', big ? 'font-semibold text-zinc-100' : 'text-zinc-300')}>{title}</span>{value != null && <span className={cn('whitespace-nowrap font-bold tnum', big ? 'text-[26px] leading-none' : 'text-base', tone ?? 'text-zinc-50')}>{value}</span>}</div>
    {children}
  </div>
);

// Las que no salen a cuenta llevan el botón sin relleno: se pueden añadir, pero no se empuja a hacerlo
export function Actions({ p, big, on, onAdd, onOpen, label = 'Añadir al cupón', tools }: { p: BasketPick; big?: boolean; on: boolean; onAdd: () => void; onOpen: () => void; label?: string; tools?: ReactNode }) {
  const quiet = !on && !isGood(p);
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={onAdd} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: ${p.title} a ${odd(p.price)}`}
        className={cn('flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-2 leading-tight transition active:scale-[.99]', quiet ? 'text-sm font-medium' : 'font-bold', big && !quiet ? 'min-h-14' : 'min-h-12', on ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400' : quiet ? 'border border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100' : 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700')}>
        {on ? <Check size={17} className="shrink-0" /> : <Plus size={17} className={cn('shrink-0', tools && 'hidden min-[420px]:max-xl:block')} />}{on ? 'En tu cupón' : label}
      </button>
      <button type="button" onClick={onOpen} aria-label={`Ver el análisis de ${p.title}`} className="min-h-12 cursor-pointer rounded-[10px] px-2.5 font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-50">Análisis</button>
      {tools}
    </div>
  );
}
// Lo que hay que saber antes de apostarla: cuota alta, la proyección en contra o el modelo muy lejos de la casa
export function notesOf(p: BasketPick) {
  const w = wordsOf(p), what = [w.what, w.when].filter(Boolean).join(' '), less = p.side === 'over' ? 'menos' : 'más';
  return [
    isHigh(p) && HIGH_TEXT,
    isAgainst(p) && (isGood(p) ? `El modelo espera ${less} ${what}, pero la cuota paga de más` : `El modelo espera ${less} ${what} que esta línea`),
    farAbove(p) && farNote(p),
    isApart(p) && APART_LABEL,
    !!p.back && `Vuelve tras ${p.back.missed} partidos sin jugar`
  ].filter(t => !!t) as string[];
}
export const Warn = ({ children }: { children: ReactNode }) => <p className="text-[13px] leading-[18px] text-amber-300">{children}</p>;

export function RelNote({ p }: { p: BasketPick }) {
  const t = relNote(p);
  return t ? <p className={cn('text-[13px] leading-[18px] tnum', isShaky(p) ? 'text-amber-300' : 'text-zinc-300')}>{t}</p> : null;
}

export interface ItemProps { p: BasketPick; colors: Colors; play: boolean; on: boolean; onAdd: () => void; onOpen: () => void; tools?: ReactNode; note?: ReactNode }
export function paint(p: BasketPick, colors: Colors) {
  const { side } = wordsOf(p), c = side === 'home' ? colors.b : colors.a;
  // El total es de los dos: media tarjeta de cada color, y la barra neutra
  return { left: c.bg, right: side ? dark(c.bg) : colors.b.bg, bar: side ? c.bar : '#d5d5db', team: side ? p.game[side] : null };
}

export function BigPick({ p, colors, play, on, onAdd, onOpen }: ItemProps) {
  const w = wordsOf(p), c = paint(p, colors), long = w.what.length > 12;
  return (
    <Reveal play={play} aria-label={p.title} className="flex flex-col gap-3">
      <div className="@container relative flex h-[250px] overflow-hidden rounded-[14px] text-white sm:h-[320px]">
        <div className="bk-door-l relative min-w-0 flex-1 overflow-hidden" style={{ background: c.left }}>
          <Ghost team={c.team ?? p.game.away} />
          <div className={cn('absolute inset-x-0 flex justify-center sm:pr-8', p.who?.headshot && 'pr-8', p.who?.headshot ? 'bottom-[66px] sm:bottom-[78px]' : 'top-[96px] sm:top-8')}><Figure p={p} big /></div>
          <div className="absolute inset-x-0 bottom-0 px-4 pb-4 pt-2.5 sm:px-8" style={{ background: c.left }}>
            <div className="line-clamp-2 text-xl font-bold leading-[1.05] sm:text-[30px]">{w.name}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-white/85 sm:text-[15px]">{w.team}<Doubt p={p} /></div>
          </div>
        </div>
        <div className="bk-door-r relative flex min-w-0 flex-1 flex-col items-end justify-end overflow-hidden pb-5 pr-4 text-right sm:justify-center sm:pb-0 sm:pr-9" style={{ background: c.right }}>
          {!c.team && <Ghost team={p.game.home} right />}
          <span className="relative text-lg font-semibold sm:text-[26px]">{w.line}</span>
          <span className={cn('relative font-extrabold leading-[.95] tracking-tight tnum', p.line >= 100 ? 'text-[42px] sm:text-[88px] @[760px]:text-[112px]' : w.when ? 'text-[76px] sm:text-[104px]' : 'text-[76px] sm:text-[124px]')}><Rise value={p.line} digits={p.line % 1 ? 1 : 0} delay={0.5} /></span>
          <span className={cn('relative mt-2 font-semibold leading-tight', !w.when && 'sm:mt-4', long ? 'text-sm sm:text-xl' : 'text-lg sm:text-[26px]')}>{w.what}{w.when && <span className="block">{w.when}</span>}</span>
        </div>
        <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-[14px] bg-zinc-950 px-3 py-2.5 text-center sm:top-1/2 sm:-translate-y-1/2 sm:px-5 sm:py-3.5">
          <div className="text-[30px] font-bold leading-none tnum sm:text-[52px]">{odd(p.price)}</div><div className="mt-1 text-[13px] text-zinc-300 sm:text-sm">{p.book}</div>
        </div>
      </div>
      <YesNo p={p} color={c.bar} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-x-9 gap-y-6 rounded-[14px] bg-surface px-5 py-5 sm:px-6">
        <Last10 p={p} color={c.bar} big /><Value p={p} big />
        <Stat title="Fiabilidad" value={<Rise value={p.rel.score} delay={0.7} />} big>
          <div className="h-[26px] overflow-hidden rounded-md bg-zinc-800"><div className="bk-sx h-full origin-left bg-zinc-300" style={{ width: `${p.rel.score}%`, animationDelay: '.9s' }} /></div>
          <p className="mt-2 text-sm text-zinc-400">{/justa/.test(relNote(p) ?? '') ? 'Justa' : 'Del cálculo'}, sobre 100</p>
        </Stat>
      </div>
      <Actions p={p} big on={on} onAdd={onAdd} onOpen={onOpen} />
    </Reveal>
  );
}

export function PickCard({ p, colors, play, on, onAdd, onOpen, tools, note }: ItemProps) {
  const w = wordsOf(p), c = paint(p, colors);
  return (
    <Reveal play={play} aria-label={p.title} className="flex min-w-0 flex-col gap-2.5">
      <div className="@container relative h-[190px] overflow-hidden rounded-[14px] text-white" style={{ background: c.left }}>
        {!c.team && <span className="absolute inset-y-0 right-0 w-1/2" style={{ background: c.right }} />}
        {c.team && <Ghost team={c.team} right />}
        <div className={cn('absolute flex justify-end', p.who?.headshot ? 'bottom-0 right-0' : 'bottom-4 right-3')}><Figure p={p} /></div>
        <div className="relative flex h-full max-w-[66%] flex-col justify-between px-4 py-[18px] @[350px]:px-5">
          <div><div className="line-clamp-2 text-[17px] font-semibold leading-tight">{w.name}</div><div className="mt-0.5 text-[13px] text-white/85">{w.team}</div><Doubt p={p} /></div>
          <div><div className="whitespace-nowrap text-[26px] font-extrabold leading-none tracking-tight tnum @[350px]:text-[30px]">{w.line} {fmtLine(p.line)}</div><div className="mt-1 text-[17px] font-semibold leading-tight">{w.what} {w.when}</div></div>
        </div>
        <div className="absolute right-3 top-3 rounded-[10px] bg-zinc-950 px-3 py-2 text-center"><div className="text-[24px] font-bold leading-none tnum">{odd(p.price)}</div><div className="mt-0.5 text-[11px] text-zinc-300">{p.book}</div></div>
      </div>
      <YesNo p={p} color={c.bar} />
      <div className="grid min-h-[112px] grid-cols-2 gap-[22px] rounded-[14px] bg-surface px-[18px] py-4"><Last10 p={p} color={c.bar} /><Value p={p} /></div>
      <RelNote p={p} />
      {!p.who && p.injury && <p className="text-[13px] leading-[18px] text-zinc-300">Cuenta con las bajas: {p.injury}</p>}
      {notesOf(p).map(t => <Warn key={t}>{t}</Warn>)}
      {note}
      <div className="mt-auto"><Actions p={p} on={on} onAdd={onAdd} onOpen={onOpen} tools={tools} /></div>
    </Reveal>
  );
}
