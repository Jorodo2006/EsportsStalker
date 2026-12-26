// Piezas de la ficha del partido de baloncesto: el panel que se anima al llegar y las filas de los dos equipos cara a cara
import type { ReactNode } from 'react';
import { cn, decimal } from '@/lib/format';
import { teamLabel } from '@/lib/basket-list';
import type { Duel } from '@/lib/basket-match';
import type { GameColor } from '@/lib/basket-colors';
import type { BasketGame } from '@/lib/types';
import { Rise } from '@/views/football/stats/shared';
import { Logo, LogoTile, Reveal } from '../shared';

export type Colors = { a: GameColor; b: GameColor };
export const twoCols = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(420px,40%)),1fr))] items-stretch gap-4';

export function Card({ play, title, sub, aside, children, className }: { play: boolean; title: string; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Reveal play={play} aria-label={title} className={cn('min-w-0 rounded-[14px] bg-surface px-4 py-5 sm:px-6', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h2 className="text-xl font-bold leading-7 text-zinc-50 sm:text-[22px]">{title}</h2>{aside}</div>
      {sub && <p className="mt-0.5 text-sm text-zinc-400">{sub}</p>}
      <div className="mt-3.5">{children}</div>
    </Reveal>
  );
}

// La hora de los datos de un bloque que va por detrás del marcador más de una actualización
export const Late = ({ at }: { at: number | null }) => (at == null ? null : <span className="text-sm text-zinc-400 tnum" title="Esta parte llega algo más tarde que el marcador">Datos de las {new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>);

// De quién es cada lado
export const Versus = ({ game }: { game: BasketGame }) => (
  <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold text-zinc-200">
    <span className="flex min-w-0 items-center gap-2"><LogoTile team={game.away} className="h-7 w-7 rounded-md" /><span className="truncate">{teamLabel(game, game.away)}</span></span>
    <span className="flex min-w-0 items-center gap-2 text-right"><span className="truncate">{teamLabel(game, game.home)}</span><LogoTile team={game.home} className="h-7 w-7 rounded-md" /></span>
  </div>
);
export { Logo, LogoTile };

export function Duels({ rows, colors }: { rows: Duel[]; colors: Colors }) {
  return <div className="flex flex-col">{rows.map((r, i) => <DuelRow key={r.label} r={r} colors={colors} delay={0.2 + Math.min(i, 8) * 0.08} />)}</div>;
}
function DuelRow({ r, colors, delay }: { r: Duel; colors: Colors; delay: number }) {
  const num = (k: 'a' | 'b') => <div className={cn('whitespace-nowrap text-lg leading-none tnum sm:text-2xl', k === 'b' && 'text-right', r.win === k ? 'font-bold text-zinc-50' : 'font-medium text-zinc-400')}><Rise value={r[k]} digits={r.digits} delay={delay} /></div>;
  const chip = (k: 'a' | 'b') => (r.win === k && r.diff != null
    ? <span className="st-pop inline-block rounded-[5px] px-1.5 text-[13px] font-bold leading-[22px] text-white tnum" style={{ background: colors[k].bg, animationDelay: `${delay + 0.7}s` }}>{r.diff < 0 ? '−' : '+'}{decimal(Math.abs(r.diff), r.digits)}</span> : null);
  const bar = (k: 'a' | 'b') => (
    <div className={cn('flex h-4 overflow-hidden bg-zinc-800 sm:h-[18px]', k === 'a' ? 'justify-end rounded-l' : 'rounded-r')}>
      <div className={cn('bk-sx h-full', k === 'a' ? 'origin-right' : 'origin-left')} style={{ width: `${(r.share[k] * 100).toFixed(1)}%`, background: colors[k].bar, animationDelay: `${delay}s` }} />
    </div>
  );
  return (
    <div className="grid grid-cols-[54px_minmax(0,1fr)_54px] items-end gap-2.5 py-[7px] sm:grid-cols-[74px_minmax(0,1fr)_74px] sm:gap-3.5">
      {num('a')}
      <div className="min-w-0">
        <div className="mb-1 grid min-h-6 grid-cols-[minmax(40px,1fr)_auto_minmax(40px,1fr)] items-center"><span>{chip('a')}</span><span className="text-center text-[13px] leading-tight text-zinc-200 sm:text-[15px]">{r.label}</span><span className="text-right">{chip('b')}</span></div>
        <div aria-hidden className="grid grid-cols-2 gap-1">{bar('a')}{bar('b')}</div>
      </div>
      {num('b')}
    </div>
  );
}
