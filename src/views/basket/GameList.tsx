// La lista de partidos de un día de baloncesto: uno destacado, los demás en tarjetas (compactas y por liga si son muchos) y los terminados
import { useMemo, type ReactNode } from 'react';
import { planList, pointsOf } from '@/lib/basket-list';
import { gameColors } from '@/lib/basket-colors';
import { useIntro } from '@/lib/stats-intro';
import { sectionId } from '@/lib/app-context';
import type { BasketGame, BasketLeague, BasketLeagueId, BasketTeamColor } from '@/lib/types';
import { LEAGUE_NAME } from '@/components/BasketAnalyzer';
import { CompetitionBlock } from '@/components/sport';
import { CompactCard, DoneCard } from './GameCards';
import { GameHero } from './GameHero';
import { Reveal, type CardOdds } from './shared';

const cards = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-5 gap-y-6';
const Title = ({ children }: { children: ReactNode }) => <h2 className="mb-3.5 text-[22px] font-bold leading-7 text-zinc-50">{children}</h2>;

// date: la entrada animada sale una vez por día y sesión; el padre la monta con key={date}. extra: lo que va entre los próximos y los terminados
export function GameList({ date, games, order, colorOf, leagues, closed, onToggle, oddsOf, noteOf, slipOf, onOpen, onOdd, extra }: {
  date: string; games: BasketGame[]; order: BasketLeagueId[]; colorOf: (league: BasketLeagueId, teamId: string) => BasketTeamColor | null; leagues?: BasketLeague[]; closed: Set<string>; onToggle: (id: string) => void;
  oddsOf: (g: BasketGame) => CardOdds; noteOf: (g: BasketGame) => string | null; slipOf: (id: string) => string[];
  onOpen: (g: BasketGame) => void; onOdd: (g: BasketGame, side: 'a' | 'b') => void; extra?: ReactNode;
}) {
  const play = useIntro(`basket-dia:${date}`);
  const p = useMemo(() => planList(games), [games]);
  const top = Math.max(130, ...p.done.flatMap(g => [g.away, g.home]).map(t => pointsOf(t) ?? 0));
  const byLeague = order.map(id => ({ id, list: p.next.filter(g => g.league === id) })).filter(x => x.list.length);
  // Adonde lleva el menú lateral: el bloque de la liga o, si no tiene, su primer partido
  const anchors = new Map<string, string>();
  for (const g of [p.hero, ...p.next, ...p.done]) {
    if (!g || g.state === 'in' || [...anchors.values()].includes(sectionId(LEAGUE_NAME[g.league])) || (p.compact && byLeague.some(x => x.id === g.league))) continue;
    anchors.set(g.id, sectionId(LEAGUE_NAME[g.league]));
  }
  const props = (g: BasketGame) => ({
    game: g, colors: gameColors(colorOf(g.league, g.away.id), colorOf(g.league, g.home.id)), id: anchors.get(g.id), odds: oddsOf(g), note: noteOf(g), inSlip: slipOf(g.id),
    onOpen: () => onOpen(g), onOdd: (s: 'a' | 'b') => onOdd(g, s)
  });
  return (
    <div className="flex min-w-0 flex-col gap-7">
      {p.hero && <Reveal key={p.hero.id} play={play} id={p.hero.state === 'in' ? 'comp-en-directo' : anchors.get(p.hero.id)} className="scroll-mt-4"><GameHero {...props(p.hero)} big /></Reveal>}
      {!!p.live.length && (
        <div className={cards}>{p.live.map((g, i) => <Reveal key={g.id} play={play}><GameHero {...props(g)} order={i} /></Reveal>)}</div>
      )}
      {p.compact ? byLeague.map(({ id, list }) => {
        const meta = leagues?.find(l => l.id === id);
        return (
          <CompetitionBlock key={id} id={sectionId(LEAGUE_NAME[id])} name={LEAGUE_NAME[id]} sub={[meta?.country, list.every(g => g.round === list[0].round) ? list[0].round : ''].filter(Boolean).join(', ')} logo={meta?.logo}
            count={list.length} open={!closed.has(id)} onToggle={() => onToggle(id)}>{list.map(g => <CompactCard key={g.id} {...props(g)} />)}</CompetitionBlock>
        );
      }) : !!p.next.length && (
        <div className={cards}>{p.next.map((g, i) => <Reveal key={g.id} play={play} id={anchors.get(g.id)} className="scroll-mt-4"><GameHero {...props(g)} order={i} /></Reveal>)}</div>
      )}
      {extra}
      {!!p.done.length && (
        <Reveal play={play} aria-label="Terminados">
          <Title>Terminados</Title>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">{p.done.map(g => <DoneCard key={g.id} {...props(g)} top={top} />)}</div>
        </Reveal>
      )}
    </div>
  );
}
