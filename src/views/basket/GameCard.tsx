// Un partido de la lista de baloncesto, por jugar, en juego o terminado: el mismo marcador que la cabecera de su ficha (LiveBoard), en compacto. Debajo,
// antes de empezar, la probabilidad y las cuotas. big: el destacado. league: dice su liga (en la lista por hora, que no va por bloques).
// at: cuándo se leyó el marcador
import { cn } from '@/lib/format';
import { pointsOf, teamLabel, teamName } from '@/lib/basket-list';
import { LEAGUE_NAME, esTime, tipOf } from '@/lib/basket-names';
import { clockOf, regLen } from '@/lib/basket-live';
import { LiveBoard } from './LiveBoard';
import { OddButton, ProbBar, type GameCardProps } from './shared';

export function GameCard({ game: g, id, colors, odds, note, inSlip, onOpen, onOdd, at, big, eager, league }: GameCardProps & { at: number; big?: boolean; eager?: boolean; league?: boolean }) {
  const a = teamLabel(g, g.away), b = teamLabel(g, g.home), sa = pointsOf(g.away), sb = pointsOf(g.home), pre = g.state === 'pre';
  const score = `${sa ?? 'sin marcador'} a ${sb ?? 'sin marcador'}`;
  return (
    <div id={id} className={cn('flex min-w-0 scroll-mt-4 flex-col gap-2.5', big && 'col-span-full')}>
      {league && <span className="truncate px-0.5 text-sm text-zinc-300">{[LEAGUE_NAME[g.league], g.round].filter(Boolean).join(', ')}</span>}
      <button type="button" data-partido onClick={onOpen} aria-label={`${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}, ${pre ? esTime(tipOf(g)) : g.state === 'in' ? `en juego, ${score}, ${g.status}` : `${score}, ${g.status || 'final'}`}`}
        className={cn('bk-lift relative flex w-full shrink-0 cursor-pointer overflow-hidden rounded-[14px]', big ? 'h-[220px] sm:h-[244px]' : 'h-[180px]')}>
        <LiveBoard game={g} colors={colors} a={sa} b={sb} clock={clockOf(g.status, g.state, regLen(g.league))} at={at} compact big={big} eager={eager} />
      </button>
      {/* En juego, ni cuotas ni probabilidad: las guardadas son de antes de empezar. Lo de abajo llena la fila: sin cuotas no queda un hueco */}
      {pre && odds && (odds.a > 1 || odds.b > 1) ? <>
        <ProbBar odds={odds} colors={colors} labels={[a, b]} />
        <div className="flex flex-1 gap-2.5">
          <OddButton value={odds.a} label={a} on={inSlip.includes('a')} onClick={() => onOdd('a')} />
          <OddButton value={odds.b} label={b} on={inSlip.includes('b')} onClick={() => onOdd('b')} />
        </div>
      </> : pre && note && <p className="grid min-h-[46px] flex-1 place-items-center rounded-[10px] border border-zinc-800 px-3 text-center text-sm text-zinc-400">{note}</p>}
    </div>
  );
}
