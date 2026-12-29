// La lista de partidos de un día de baloncesto: por liga, por jornada o por hora (lo elige quien la mira). Todos llevan la misma tarjeta, con uno
// destacado, y van por tandas: en juego, próximos y terminados, cada una en sus filas. Nada se anima al cargar: hay días con más de 20
import { useMemo, type ReactNode } from 'react';
import { groupGames, heroOf, runsOf, type GroupBy } from '@/lib/basket-list';
import { gameColors } from '@/lib/basket-colors';
import { sectionId } from '@/lib/app-context';
import { cn } from '@/lib/format';
import type { BasketGame, BasketLeague, BasketLeagueId, BasketTeamColor } from '@/lib/types';
import { LEAGUE_NAME } from '@/lib/basket-names';
import { CompetitionBlock, LiveDot } from '@/components/sport';
import { GameCard } from './GameCard';
import type { CardOdds } from './shared';

const RUN = { in: 'En juego', pre: 'Próximos', post: 'Terminados' };
// «dom 27», para que quepa en el móvil
const shortDay = (d: string, day = true) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', ...(day && { day: 'numeric' }) }).replace(/[.,]/g, '');

// extra: lo que va debajo de los partidos
export function GameList({ games, by, order, colorOf, leagues, closed, onToggle, oddsOf, noteOf, slipOf, readAt, onOpen, onOdd, extra }: {
  games: BasketGame[]; by: GroupBy; order: BasketLeagueId[]; colorOf: (league: BasketLeagueId, teamId: string) => BasketTeamColor | null; leagues?: BasketLeague[]; closed: Set<string>; onToggle: (id: string) => void;
  readAt: (g: BasketGame) => number; oddsOf: (g: BasketGame) => CardOdds; noteOf: (g: BasketGame) => string | null; slipOf: (id: string) => string[];
  onOpen: (g: BasketGame) => void; onOdd: (g: BasketGame, side: 'a' | 'b') => void; extra?: ReactNode;
}) {
  const hour = by === 'hour', hero = useMemo(() => heroOf(games), [games]);
  const groups = useMemo(() => (by === 'hour' ? [] : groupGames(games, by, order)), [games, by, order]);
  // Adonde lleva el menú lateral: el bloque de la liga (el primero, si hay dos jornadas) o, por hora, su primer partido
  const firstOf = (l: BasketLeagueId) => groups.find(x => x.league === l);
  const anchors = new Map<string, string>();
  if (hero?.state === 'in') anchors.set(hero.id, 'comp-en-directo');
  if (hour) for (const g of runsOf(games, true).flatMap(r => r.games)) {
    const id = sectionId(LEAGUE_NAME[g.league]);
    if (g.state !== 'in' && ![...anchors.values()].includes(id)) anchors.set(g.id, id);
  }
  // Los que caben en la primera pantalla cargan sus escudos enseguida; los demás, al bajar
  const first = new Set((hour ? runsOf(games, true) : groups.filter(x => !closed.has(x.league)).flatMap(x => runsOf(x.games))).flatMap(r => r.games).slice(0, 6).map(g => g.id));
  // El título de una tanda sale una vez; «Próximos» y «Terminados», sólo si hay más de una
  const list = (l: BasketGame[]) => runsOf(l, hour).map((r, i, all) => (
    <section key={r.games[0].id} aria-label={RUN[r.state]} className={cn('min-w-0', i > 0 && 'mt-7')}>
      {(r.state === 'in' || all.length > 1) && <h3 className={cn('ui-tanda mb-2.5 flex items-center gap-1.5 px-0.5 text-sm font-semibold', r.state === 'in' ? 'text-directo' : 'text-zinc-300')}>{r.state === 'in' && <LiveDot />}{RUN[r.state]}</h3>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-5 gap-y-6">
        {r.games.map(g => (
          <GameCard key={g.id} game={g} id={anchors.get(g.id)} colors={gameColors(colorOf(g.league, g.away.id), colorOf(g.league, g.home.id))} odds={oddsOf(g)} note={noteOf(g)} inSlip={slipOf(g.id)}
            at={readAt(g)} big={g.id === hero?.id} eager={first.has(g.id)} league={hour} onOpen={() => onOpen(g)} onOdd={s => onOdd(g, s)} />
        ))}
      </div>
    </section>
  ));
  return (
    <div className="flex min-w-0 flex-col gap-7">
      {hour ? <div>{list(games)}</div> : groups.map(x => {
        const meta = leagues?.find(l => l.id === x.league), round = x.games.every(g => g.round === x.games[0].round) ? x.games[0].round : '';
        const sub = x.day
          ? round || `Jornada del ${shortDay(x.day)}${x.late ? ` y madrugada del ${shortDay(x.late, false)}` : ''}`
          : [meta?.country, round].filter(Boolean).join(', ');
        return (
          <CompetitionBlock key={x.key} id={firstOf(x.league) === x ? sectionId(LEAGUE_NAME[x.league]) : undefined} name={LEAGUE_NAME[x.league]} sub={sub} logo={meta?.logo}
            count={x.games.length} live={x.live} open={!closed.has(x.league)} onToggle={() => onToggle(x.league)} grid="block">{list(x.games)}</CompetitionBlock>
        );
      })}
      {extra}
    </div>
  );
}
