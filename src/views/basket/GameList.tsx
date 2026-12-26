// La lista de partidos de un día de baloncesto: por liga, por jornada o por hora (lo elige quien la mira), con uno destacado, los demás en
// tarjetas (compactas si son muchos) y los terminados al final
import { useMemo, type ReactNode } from 'react';
import { groupGames, planList, pointsOf, type GroupBy } from '@/lib/basket-list';
import { gameColors } from '@/lib/basket-colors';
import { useIntro } from '@/lib/stats-intro';
import { sectionId } from '@/lib/app-context';
import type { BasketGame, BasketLeague, BasketLeagueId, BasketTeamColor } from '@/lib/types';
import { LEAGUE_NAME } from '@/lib/basket-names';
import { CompetitionBlock } from '@/components/sport';
import { CompactCard, DoneCard } from './GameCards';
import { GameHero } from './GameHero';
import { Reveal, type CardOdds } from './shared';

const cards = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-5 gap-y-6';
const small = 'grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] items-start gap-3';
// «dom 27», para que quepa en el móvil
const shortDay = (d: string, day = true) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', ...(day && { day: 'numeric' }) }).replace(/[.,]/g, '');
const Title = ({ children }: { children: ReactNode }) => <h2 className="mb-3.5 text-[22px] font-bold leading-7 text-zinc-50">{children}</h2>;

// date: la entrada animada sale una vez por día y sesión; el padre la monta con key={date}. extra: lo que va entre los próximos y los terminados
export function GameList({ date, games, by, order, colorOf, leagues, closed, onToggle, oddsOf, noteOf, slipOf, readAt, onOpen, onOdd, extra }: {
  date: string; games: BasketGame[]; by: GroupBy; order: BasketLeagueId[]; colorOf: (league: BasketLeagueId, teamId: string) => BasketTeamColor | null; leagues?: BasketLeague[]; closed: Set<string>; onToggle: (id: string) => void;
  readAt: (g: BasketGame) => number; oddsOf: (g: BasketGame) => CardOdds; noteOf: (g: BasketGame) => string | null; slipOf: (id: string) => string[];
  onOpen: (g: BasketGame) => void; onOdd: (g: BasketGame, side: 'a' | 'b') => void; extra?: ReactNode;
}) {
  const play = useIntro(`basket-dia:${date}`);
  const p = useMemo(() => planList(games), [games]);
  const groups = useMemo(() => (by === 'hour' ? [] : groupGames(games.filter(g => g.state !== 'post'), by, order)), [games, by, order]);
  // El grande es siempre el primero de la pantalla: por bloques, el primero del primer bloque
  const hero = by === 'hour' ? p.hero : groups[0]?.games[0] ?? null;
  // Los terminados también juntos por liga, salvo por hora
  const done = by === 'hour' ? p.done : [...p.done].sort((a, b) => order.indexOf(a.league) - order.indexOf(b.league));
  const top = Math.max(130, ...p.done.flatMap(g => [g.away, g.home]).map(t => pointsOf(t) ?? 0));
  // Adonde lleva el menú lateral: el bloque de la liga (el primero, si hay dos jornadas) o, si no tiene, su primer partido
  const firstOf = (l: BasketLeagueId) => groups.find(x => x.league === l);
  const anchors = new Map<string, string>(), firstLive = (by === 'hour' ? [p.hero] : groups.flatMap(x => x.games)).find(g => g?.state === 'in');
  if (firstLive) anchors.set(firstLive.id, 'comp-en-directo');
  for (const g of [p.hero, ...p.next, ...done]) {
    if (!g || g.state === 'in' || firstOf(g.league) || [...anchors.values()].includes(sectionId(LEAGUE_NAME[g.league]))) continue;
    anchors.set(g.id, sectionId(LEAGUE_NAME[g.league]));
  }
  const props = (g: BasketGame) => ({
    game: g, colors: gameColors(colorOf(g.league, g.away.id), colorOf(g.league, g.home.id)), id: anchors.get(g.id), odds: oddsOf(g), note: noteOf(g), inSlip: slipOf(g.id),
    onOpen: () => onOpen(g), onOdd: (s: 'a' | 'b') => onOdd(g, s)
  });
  // El destacado, a todo el ancho; los que están en juego, siempre en grande
  const card = (g: BasketGame, i: number) => {
    const big = g === hero, inGroup = by !== 'hour';
    if (p.compact && !big && g.state !== 'in') return <CompactCard key={g.id} {...props(g)} league={!inGroup} />;
    return <Reveal key={g.id} play={play} id={anchors.get(g.id)} className={big ? 'col-span-full min-w-0 scroll-mt-4' : 'min-w-0 scroll-mt-4'}><GameHero {...props(g)} at={readAt(g)} big={big} order={i} inGroup={inGroup} /></Reveal>;
  };
  const grid = p.compact ? small : cards;
  return (
    <div className="flex min-w-0 flex-col gap-7">
      {by === 'hour' ? !!p.hero && <div className={grid}>{[p.hero, ...p.live, ...p.next].map(card)}</div> : groups.map(x => {
        const meta = leagues?.find(l => l.id === x.league), round = x.games.every(g => g.round === x.games[0].round) ? x.games[0].round : '';
        const sub = x.day
          ? round || `Jornada del ${shortDay(x.day)}${x.late ? ` y madrugada del ${shortDay(x.late, false)}` : ''}`
          : [meta?.country, round].filter(Boolean).join(', ');
        return (
          <CompetitionBlock key={x.key} id={firstOf(x.league) === x ? sectionId(LEAGUE_NAME[x.league]) : undefined} name={LEAGUE_NAME[x.league]} sub={sub} logo={meta?.logo}
            count={x.games.length} live={x.live} open={!closed.has(x.league)} onToggle={() => onToggle(x.league)} grid={grid}>{x.games.map(card)}</CompetitionBlock>
        );
      })}
      {extra}
      {!!done.length && (
        <Reveal play={play} aria-label="Terminados">
          <Title>Terminados</Title>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">{done.map(g => <DoneCard key={g.id} {...props(g)} top={top} />)}</div>
        </Reveal>
      )}
    </div>
  );
}
