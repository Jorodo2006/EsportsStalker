// Un partido por jugar o en juego de la lista de baloncesto, con media tarjeta de cada equipo. big: el destacado. inGroup: va dentro del
// bloque de su liga, que ya la dice
import { cn } from '@/lib/format';
import { pointsOf, teamLabel, teamName } from '@/lib/basket-list';
import { LEAGUE_NAME, esTime } from '@/components/BasketAnalyzer';
import { LiveDot, Score } from '@/components/sport';
import { Half, OddButton, ProbBar, type GameCardProps } from './shared';

export function GameHero({ game: g, colors, odds, note, inSlip, onOpen, onOdd, big, order = 0, inGroup }: GameCardProps & { big?: boolean; order?: number; inGroup?: boolean }) {
  const live = g.state === 'in', a = teamLabel(g, g.away), b = teamLabel(g, g.home), at = big ? 0.35 : 0.55 + Math.min(order, 5) * 0.1;
  const sa = pointsOf(g.away), sb = pointsOf(g.home), tone = (x: number | null, y: number | null) => (x != null && y != null && x < y ? 'text-zinc-400' : 'text-zinc-50');
  const time = esTime(g.date);
  return (
    <div className={cn('flex min-w-0 flex-col', big ? 'gap-3' : 'gap-2.5')}>
      {(live || !inGroup) && <div className="flex min-w-0 items-center gap-2 px-0.5 text-sm text-zinc-300">
        {live && <span className="flex shrink-0 items-center gap-1.5 font-semibold text-directo"><LiveDot />En juego</span>}
        {!inGroup && <span className="truncate">{[LEAGUE_NAME[g.league], g.round].filter(Boolean).join(', ')}</span>}
      </div>}
      <button type="button" data-partido onClick={onOpen} aria-label={`${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}, ${live ? `en juego, ${sa ?? 'sin marcador'} a ${sb ?? 'sin marcador'}, ${g.status}` : time}`}
        className={cn('bk-lift relative flex w-full cursor-pointer overflow-hidden rounded-[14px]', big ? 'h-[210px] sm:h-[300px]' : 'h-[180px]')}>
        <Half game={g} side="away" color={colors.a} label={a} big={big} delay={at} />
        <Half game={g} side="home" color={colors.b} label={b} big={big} delay={at + 0.12} />
        <span className={cn('absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 whitespace-nowrap rounded-xl bg-zinc-950 font-bold leading-none tnum text-zinc-50', big ? 'px-2.5 py-2.5 sm:px-[22px] sm:py-3.5' : 'px-2.5 py-2')}>
          {live
            ? <span className={cn('flex items-center', big ? 'gap-1 text-2xl sm:gap-3 sm:text-[52px]' : 'gap-1 text-2xl')}><Score value={sa ?? '–'} className={tone(sa, sb)} /><span className="font-normal text-zinc-500">-</span><Score value={sb ?? '–'} className={tone(sb, sa)} /></span>
            : <span className={big ? 'text-[28px] sm:text-[56px]' : 'text-[28px]'}>{time}</span>}
          {live && g.status && <span className="max-w-[104px] truncate text-xs font-medium text-zinc-300 sm:max-w-[200px]">{g.status}</span>}
        </span>
      </button>
      {odds && (odds.a > 1 || odds.b > 1) && <>
        {/* En juego las cuotas son de antes de empezar: la probabilidad ya no valdría */}
        {!live && <ProbBar odds={odds} colors={colors} labels={[a, b]} delay={at + 0.35} />}
        <div className="flex gap-2.5">
          <OddButton value={odds.a} label={a} on={inSlip.includes('a')} onClick={() => onOdd('a')} />
          <OddButton value={odds.b} label={b} on={inSlip.includes('b')} onClick={() => onOdd('b')} />
        </div>
      </>}
      {!odds && note && !live && <p className="rounded-[10px] border border-zinc-800 px-3 py-3 text-center text-sm text-zinc-400">{note}</p>}
    </div>
  );
}
