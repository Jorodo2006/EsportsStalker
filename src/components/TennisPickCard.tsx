// Las recomendaciones de tenis con el aspecto del baloncesto (desde el 31-12-2026, decisión de Hugo): la tarjeta pequeña de cada una (como
// PickCard small, FootballPickCard y MmaPickCard) y la mejor opción en grande (las clases de pick-hero.css, como TopPick de BasketPicks.tsx).
// El dibujo es la pista del cartel (TennisPoster.tsx): la red separa la apuesta, sobre el color de su circuito, del campo de su jugador, del
// color de la superficie. Las usan las de la ATP y la WTA (TennisPicks.tsx) y las del motor de los Challenger (ChallengerPicks.tsx).
// Ni la superficie ni el circuito dicen si una apuesta es buena: lo verde es sólo lo que sale a cuenta
import { useState, type ReactNode } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import type { PlanPick } from '@/lib/plan';
import { shortTitle } from '@/lib/tennis-picks';
import type { TennisSurface } from '@/lib/types';
import type { Reliability } from '@/lib/value';
import { BookTag } from './BookIcon';
import { PickOdd, p0, signed } from './PickParts';
import { SaveStar } from './SavedPicks';
import { ReliabilityMeter } from './ValuePanel';
import { surname } from './viz';
import './tenis.css';
import './pick-hero.css';
import './tenis-picks.css';

export interface CardPlayer { name: string; photo?: string; flag?: string | null }
// side: de quién es la apuesta; null, del partido (totales, tie-break), y salen los dos
export interface TennisCardPick {
  circuit: 'atp' | 'wta' | 'challenger'; surface: TennisSurface | null; a: CardPlayer; b: CardPlayer; side: 'a' | 'b' | null;
  title: string; tip?: string; p: number; ev: number; good: boolean; price: number; book: string; fair?: number; rel?: Reliability | null; why: string;
}

const SUELO: Record<TennisSurface, string> = { Hard: 'tc-dura', Clay: 'tc-tierra', Grass: 'tc-hierba' };
const LADO = { atp: '', wta: 'tk-wta', challenger: 'tk-ch' };
const rootOf = (x: TennisCardPick) => cn('tk', LADO[x.circuit], x.surface && SUELO[x.surface], !x.side && 'tk-dos');
const facesOf = (x: TennisCardPick) => (x.side ? [x[x.side]] : [x.a, x.b]);

// Media pista: de la red (a la izquierda) a la línea de fondo
const Campo = () => (
  <span aria-hidden className="tk-campo">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <rect className="tc-suelo" x="0" y="9" width="88" height="82" />
      <g className="tc-lineas"><path d="M0 9H88V91H0" /><path d="M0 19.5H88M0 80.5H88" /><path d="M46 19.5V80.5M0 50H46M85 50H88" /></g>
    </svg>
  </span>
);
function Cara({ p, px, lazy }: { p: CardPlayer; px: number; lazy?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="tk-cara">
      <span>{p.photo && broken !== p.photo ? <img src={sized(p.photo, px)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => setBroken(p.photo!)} /> : <i>{initialsOf(p.name)}</i>}</span>
      {p.flag && <img src={sized(p.flag, 32)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" />}
    </span>
  );
}

// La tarjeta pequeña, para las listas por riesgo (SMALL_LIST de PickParts.tsx). onOpen: abre el partido (en la pantalla Recomendaciones);
// context: lo que va bajo el nombre (la hora y el rival); tools: el botón de volver a leer; note: avisos de ese partido
export function TennisPickCard({ x, onAdd, onOpen, context, tools, save, note }: {
  x: TennisCardPick; onAdd: () => void; onOpen?: () => void; context?: ReactNode; tools?: ReactNode; save?: PlanPick; note?: ReactNode;
}) {
  const head = <>
    <Campo />
    <span className="tk-caras">{facesOf(x).map(p => <Cara key={p.name} p={p} px={120} lazy />)}</span>
    <span className="tk-txt">
      <span className="block min-w-0">
        <span className="tk-nom">{x.side ? x[x.side].name : `${surname(x.a.name)} - ${surname(x.b.name)}`}</span>
        {context && <span className="tk-ctx">{context}</span>}
      </span>
      <span className="tk-tit">{x.side ? shortTitle(x.title, x[x.side].name) : x.title}</span>
    </span>
  </>;
  const cls = cn('tk-cab', rootOf(x));
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl bg-surface" title={x.tip}>
      {onOpen ? <button type="button" onClick={onOpen} aria-label={`${x.title}: abrir el partido`} className={cls}>{head}</button> : <div className={cls}>{head}</div>}
      <div className="flex items-center gap-1.5 px-3 pt-2">
        <span className="flex flex-1 items-center gap-2.5 whitespace-nowrap tnum">
          <span title="Probabilidad: lo a menudo que debería salir, según el modelo mezclado con la casa"><span className="block text-[15px] font-bold leading-5 text-zinc-50">{p0(x.p)}</span><span className="block text-[11px] leading-3 text-zinc-500">prob.</span></span>
          <span title="Valor esperado por cada euro apostado con esta probabilidad y esta cuota"><span className={cn('block text-[15px] font-semibold leading-5', x.good ? 'text-emerald-400' : x.ev > 0 ? 'text-zinc-200' : 'text-zinc-500')}>{signed(x.ev)}</span><span className="block text-[11px] leading-3 text-zinc-500">valor</span></span>
        </span>
        {tools}
        <PickOdd price={x.price} book={x.book} fair={x.fair} onAdd={onAdd} quiet={!x.good} />
        {save && <SaveStar pick={save} />}
      </div>
      <div className="flex flex-col gap-1 px-3 pb-2.5 pt-1.5 text-xs leading-4">
        <p className="truncate text-zinc-400" title={x.why}>{x.rel?.label && <span className="text-zinc-300">Fiabilidad {x.rel.label.toLowerCase()} · </span>}{x.why}</p>
        {note}
      </div>
    </div>
  );
}

// La mejor opción, en grande. Debajo, lo que hay que leer con calma: fiabilidad, cuota justa, valor y los últimos 10 de su jugador. onOpen:
// abre el partido; sub: el partido y la hora; tools: volver a leer; below: por qué sale y cómo llegan
export function TennisTopPick({ x, sub, last10, onOpen, onAdd, save, tools, below }: {
  x: TennisCardPick; sub?: ReactNode; last10?: { won: number; lost: number } | null; onOpen?: () => void; onAdd: () => void; save?: PlanPick; tools?: ReactNode; below?: ReactNode;
}) {
  const n = last10 ? last10.won + last10.lost : 0;
  const txt = <>
    <span className="ph-cara"><span className="tk-caras">{facesOf(x).map(p => <Cara key={p.name} p={p} px={250} />)}</span></span>
    <span className="ph-txt">
      <span className="ph-tit font-score">{x.title}</span>
      <span className="ph-sub">{sub}{x.why}</span>
      {onOpen && <span className="ph-ver">Pulsa para ver el partido<ChevronRight size={14} className="shrink-0" /></span>}
    </span>
  </>;
  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className={cn('ph tk-ph', rootOf(x))}>
        <div className="ph-caja">
          <span aria-hidden className="ph-fondo"><Campo /></span>
          {onOpen ? <button type="button" onClick={onOpen} title={x.tip} className="ph-abre">{txt}</button> : <div title={x.tip} className="ph-abre tk-quieto">{txt}</div>}
          <div className="ph-base">
            <span className="ph-prob font-score" title={x.tip}><b>{p0(x.p)}</b><small>Probabilidad</small></span>
            <button type="button" onClick={onAdd} title="Añadir al cupón" className="ph-cap font-score">
              <span className="ph-cuota"><Plus size={15} />{odd(x.price)}</span>
              <BookTag name={x.book} size={11} className="ph-casa" />
            </button>
          </div>
          {save && <SaveStar pick={save} className="ph-fav" />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1">
        {x.rel && (
          <div className="min-w-44 flex-1 sm:max-w-64">
            <div className="mb-1 flex justify-between font-score text-nota font-semibold text-zinc-400"><span>Fiabilidad del cálculo</span><span>{x.rel.label}</span></div>
            <ReliabilityMeter rel={x.rel} />
          </div>
        )}
        {n > 0 && x.side && (
          <span className="flex items-center gap-2 text-fila text-zinc-400" title={`Partidos ganados de los últimos ${n} de ${x[x.side].name}`}>Últimos {n} <span className="font-semibold text-zinc-100 tnum">{last10!.won}/{n}</span>
            <span aria-hidden className="tk-diez">{Array.from({ length: n }, (_, i) => <span key={i} className={i < last10!.won ? undefined : 'no'} />)}</span>
          </span>
        )}
        {x.fair != null && <span className="text-fila text-zinc-400">Justa <span className="tnum text-zinc-200">{odd(x.fair)}</span></span>}
        <span title="Valor esperado por cada euro con esta probabilidad y esta cuota. Si es negativo, a la larga gana la casa." className={cn('text-fila font-semibold tnum', x.good ? 'text-[var(--tv-mark)]' : 'text-zinc-200')}>{x.good ? 'Con valor ' : 'Valor '}{signed(x.ev)}</span>
        {tools && <span className="ml-auto">{tools}</span>}
      </div>
      {below}
    </div>
  );
}
