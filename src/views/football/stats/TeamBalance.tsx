// El balance de un equipo: puntos, una casilla por partido jugado (ganados, empatados y perdidos) y sus últimos 5
import type { CSSProperties } from 'react';
import { cn } from '@/lib/format';
import type { FootballPastGame, FootballStandingRow } from '@/lib/types';
import type { TeamColors } from '@/lib/match-colors';
import { Crest, Rise, type Side } from './shared';

type Result = 'G' | 'E' | 'P';
const look = (r: Result, c: TeamColors): CSSProperties => (r === 'G' ? { background: c.main, color: c.onMain } : r === 'E' ? { background: c.dim, color: c.onDim } : { border: `1px solid ${c.dim}`, color: '#c9c9d2' });

export function TeamBalance({ side, stand, form, table }: { side: Side; stand: FootballStandingRow | null; form: FootballPastGame[]; table: boolean }) {
  const { team, colors } = side;
  // El orden es el de verdad, del más reciente al más antiguo
  const last = form.filter((g): g is FootballPastGame & { result: Result } => !!g.result).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 5);
  const games = stand ? (['G', 'E', 'P'] as const).flatMap((r, i) => Array<Result>([stand.won, stand.drawn, stand.lost][i]).fill(r)) : [];
  return (
    <div className="grid min-w-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-4 sm:gap-5">
      <div className="text-center">
        <Crest team={team} className="mx-auto h-12 w-12 sm:h-14 sm:w-14" />
        {table && <>
          <div className="mt-2 font-score text-[34px] font-bold leading-none tnum" style={{ color: colors.text }}><Rise value={stand?.points ?? null} delay={0.8} /></div>
          <div className="mt-1 text-xs text-zinc-400">puntos</div>
        </>}
      </div>
      <div className="min-w-0">
        {table && <>
          {!!games.length && (
            <div role="img" aria-label={`${stand!.won} ganados, ${stand!.drawn} empatados y ${stand!.lost} perdidos`} className={cn('flex', games.length > 24 ? 'gap-px sm:gap-0.5' : 'gap-[3px]')}>
              {games.map((r, i) => <div key={i} className="st-up h-9 min-w-0 flex-1 rounded-[3px] sm:h-11" style={{ ...look(r, colors), animationDelay: `${(0.8 + (i * 0.88) / games.length).toFixed(2)}s` }} />)}
            </div>
          )}
          <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[13px] text-zinc-300 tnum">
            <span>{stand ? `${stand.won} G, ${stand.drawn} E, ${stand.lost} P` : '–'}</span>
            <span>{stand ? `${Math.round((100 * stand.won) / stand.played)} %` : '–'} victorias</span>
          </div>
        </>}
        <div className={cn('flex items-center justify-between gap-3 text-[13px] text-zinc-300', table && 'mt-3')}>
          <span title="El más reciente, primero">Últimos 5</span>
          {last.length ? (
            <ol className="flex gap-1" aria-label="Últimos partidos, el más reciente primero">
              {last.map((g, i) => (
                <li key={g.id} title={`${g.result} ${g.score} ${g.home ? 'en casa con' : 'fuera con'} ${g.opponent.name}${g.league ? ` (${g.league})` : ''}`}
                  className="st-pop grid h-7 w-7 place-items-center rounded-[4px] text-[13px] font-bold" style={{ ...look(g.result, colors), animationDelay: `${(1.7 + i * 0.09).toFixed(2)}s` }}>{g.result}</li>
              ))}
            </ol>
          ) : <span>–</span>}
        </div>
      </div>
    </div>
  );
}
