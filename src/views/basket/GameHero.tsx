// Un partido por jugar o en juego de la lista de baloncesto, con media tarjeta de cada equipo. big: el destacado. inGroup: va dentro del
// bloque de su liga, que ya la dice. at: cuándo se leyó el marcador. En juego es el mismo marcador que la cabecera de la ficha (LiveBoard)
import { cn } from '@/lib/format';
import { pointsOf, teamLabel, teamName } from '@/lib/basket-list';
import { LEAGUE_NAME, esTime } from '@/lib/basket-names';
import { clockOf, regLen } from '@/lib/basket-live';
import { LiveDot } from '@/components/sport';
import { LiveBoard } from './LiveBoard';
import { Half, OddButton, ProbBar, type GameCardProps } from './shared';

export function GameHero({ game: g, colors, odds, note, inSlip, onOpen, onOdd, at: readAt, big, order = 0, inGroup }: GameCardProps & { at: number; big?: boolean; order?: number; inGroup?: boolean }) {
  const live = g.state === 'in', a = teamLabel(g, g.away), b = teamLabel(g, g.home), at = big ? 0.35 : 0.55 + Math.min(order, 5) * 0.1;
  const sa = pointsOf(g.away), sb = pointsOf(g.home);
  const time = esTime(g.date);
  return (
    <div className={cn('flex min-w-0 flex-col', big ? 'gap-3' : 'gap-2.5')}>
      {(live || !inGroup) && <div className="flex min-w-0 items-center gap-2 px-0.5 text-sm text-zinc-300">
        {live && <span className="flex shrink-0 items-center gap-1.5 font-semibold text-directo"><LiveDot />En juego</span>}
        {!inGroup && <span className="truncate">{[LEAGUE_NAME[g.league], g.round].filter(Boolean).join(', ')}</span>}
      </div>}
      <button type="button" data-partido onClick={onOpen} aria-label={`${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}, ${live ? `en juego, ${sa ?? 'sin marcador'} a ${sb ?? 'sin marcador'}, ${g.status}` : time}`}
        className={cn('bk-lift relative flex w-full cursor-pointer overflow-hidden rounded-[14px]', big ? (live ? 'h-[220px] sm:h-[300px]' : 'h-[210px] sm:h-[300px]') : 'h-[180px]')}>
        {live ? <LiveBoard game={g} colors={colors} a={sa} b={sb} clock={clockOf(g.status, 'in', regLen(g.league))} at={readAt} className="h-full" /> : <>
          <Half game={g} side="away" color={colors.a} label={a} big={big} delay={at} />
          <Half game={g} side="home" color={colors.b} label={b} big={big} delay={at + 0.12} />
          <span className={cn('absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl bg-zinc-950 font-bold leading-none tnum text-zinc-50', big ? 'px-2.5 py-2.5 text-[28px] sm:px-[22px] sm:py-3.5 sm:text-[56px]' : 'px-2.5 py-2 text-[28px]')}>{time}</span>
        </>}
      </button>
      {/* En juego, ni cuotas ni probabilidad: las guardadas son de antes de empezar */}
      {!live && odds && (odds.a > 1 || odds.b > 1) && <>
        <ProbBar odds={odds} colors={colors} labels={[a, b]} delay={at + 0.35} />
        <div className="flex gap-2.5">
          <OddButton value={odds.a} label={a} on={inSlip.includes('a')} onClick={() => onOdd('a')} />
          <OddButton value={odds.b} label={b} on={inSlip.includes('b')} onClick={() => onOdd('b')} />
        </div>
      </>}
      {!odds && note && !live && <p className="rounded-[10px] border border-zinc-800 px-3 py-3 text-center text-sm text-zinc-400">{note}</p>}
    </div>
  );
}
