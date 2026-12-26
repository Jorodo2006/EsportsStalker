// Las tarjetas pequeñas de la lista de baloncesto: la compacta (días con muchos partidos) y la de un partido terminado
import { cn } from '@/lib/format';
import { pointsOf, teamLabel, teamName } from '@/lib/basket-list';
import { LEAGUE_NAME, esTime } from '@/components/BasketAnalyzer';
import { FitName, LiveDot, Score } from '@/components/sport';
import { Rise } from '../football/stats/shared';
import { LogoTile, OddButton, type GameCardProps } from './shared';

const box = 'bk-lift rounded-[14px] border border-zinc-800 bg-surface';

// league: dice su liga (en la lista por hora, que no va por bloques)
export function CompactCard({ game: g, id, odds, note, inSlip, onOpen, onOdd, league }: GameCardProps & { league?: boolean }) {
  const live = g.state === 'in', any = !!odds && (odds.a > 1 || odds.b > 1);
  const row = (k: 'a' | 'b') => {
    const t = k === 'a' ? g.away : g.home;
    return (
      <button type="button" onClick={onOpen} tabIndex={k === 'a' ? 0 : -1} aria-hidden={k === 'b' || undefined} aria-label={k === 'a' ? `${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}, ${live ? 'en juego' : esTime(g.date)}` : undefined}
        className="flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
        <LogoTile team={t} className="h-9 w-9" />
        <FitName name={teamName(g.league, t)} alt={teamLabel(g, t)} className="text-[15px] font-semibold text-zinc-50" />
        {live && <Score value={pointsOf(t) ?? '–'} className="shrink-0 text-[22px] font-bold tnum text-zinc-50" />}
      </button>
    );
  };
  return (
    <div data-partido id={id} className={cn(box, 'flex min-w-0 scroll-mt-4 flex-col gap-2 p-3.5')}>
      <div className="flex min-w-0 items-baseline gap-2">
        {live ? <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-directo"><LiveDot /><span className="truncate">{g.status || 'En juego'}</span></span> : <span className="text-lg font-bold leading-6 tnum text-zinc-50">{esTime(g.date)}</span>}
        {league && <span className="min-w-0 truncate text-xs text-zinc-300">{LEAGUE_NAME[g.league]}</span>}
        {!any && note && !live && <span className="ml-auto truncate text-xs text-zinc-400">{note}</span>}
      </div>
      {(['a', 'b'] as const).map(k => (
        <div key={k} className="flex min-w-0 items-center gap-2.5">{row(k)}
          {any && <OddButton small value={odds[k]} label={teamLabel(g, k === 'a' ? g.away : g.home)} on={inSlip.includes(k)} onClick={() => onOdd(k)} />}
        </div>
      ))}
    </div>
  );
}

// top: los puntos de la barra llena, los mismos en todas las tarjetas para poder compararlas
export function DoneCard({ game: g, colors, id, top, onOpen }: Pick<GameCardProps, 'game' | 'colors' | 'id' | 'onOpen'> & { top: number }) {
  const pa = pointsOf(g.away), pb = pointsOf(g.home);
  const row = (k: 'a' | 'b') => {
    const t = k === 'a' ? g.away : g.home, p = k === 'a' ? pa : pb, o = k === 'a' ? pb : pa, won = p != null && o != null && p > o;
    return (
      <span className="grid grid-cols-[44px_minmax(0,1fr)_60px] items-center gap-3">
        <LogoTile team={t} className="h-11 w-11" />
        <span className="flex min-w-0 flex-col gap-1.5">
          <span title={teamName(g.league, t)} className={cn('truncate text-[15px] leading-5', won ? 'font-semibold text-zinc-50' : 'text-zinc-300')}>{teamLabel(g, t)}</span>
          {p != null && <span className="h-2.5 rounded-[3px] bg-zinc-800"><span className="bk-sx block h-full origin-left rounded-[3px]" style={{ width: `${(p / top) * 100}%`, background: won ? colors[k].bar : '#5d6b80', animationDelay: '.3s' }} /></span>}
        </span>
        <span className={cn('text-right text-[28px] leading-none tnum', won ? 'font-extrabold text-zinc-50' : 'font-medium text-zinc-300')}><Rise value={p} delay={0.3} /></span>
      </span>
    );
  };
  return (
    <button type="button" id={id} data-partido onClick={onOpen} aria-label={`${teamName(g.league, g.away)} ${pa ?? 'sin marcador'}, ${teamName(g.league, g.home)} ${pb ?? 'sin marcador'}, final`} className={cn(box, 'flex w-full min-w-0 cursor-pointer scroll-mt-4 flex-col gap-3.5 px-[18px] pb-[18px] pt-4 text-left')}>
      <span className="text-sm text-zinc-300">{LEAGUE_NAME[g.league]}, {/final/i.test(g.status) || !g.status ? 'final' : g.status}</span>
      {row('a')}{row('b')}
    </button>
  );
}
