// Valorar una combinada, baloncesto: las selecciones de un ticket que no están entre las líneas calculadas (no hemos leído esa línea o
// ese partido) se calculan aquí, como las recomendaciones (playerPicks y teamPicks de basket-picks.ts), con la línea del ticket añadida
// a las cuotas del partido (withTicketOdds). El modelo saca la probabilidad de los partidos de cada jugador y de cada equipo; la cuota del
// ticket hace de casa. Mismas claves de consulta que la ficha del partido: comparte lo que ya esté cargado
import { tipOf } from '@/lib/basket-names';
import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { playerPicks } from '@/lib/basket-picks';
import { teamPicksOf } from '@/lib/basket-day';
import { basketPlanPick } from '@/lib/plan-sources';
import { houseWinner, withTicketOdds, type TicketPrice } from '@/lib/ticket-odds';
import { oddsMeta } from '@/lib/odds-live';
import { OWN_REL } from '@/lib/combo-check';
import { useBasketWeights } from '@/lib/basket-weights';
import type { PlanPick } from '@/lib/plan';
import type { BasketGame, BetRef } from '@/lib/types';
import { targetOfGame } from '@/components/BasketOdds';

export interface TicketBasketLeg { ref: BetRef; odds: number; selection: string }
const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

export function useTicketBasket(legs: TicketBasketLeg[]): { picks: PlanPick[]; loading: boolean } {
  const weights = useBasketWeights();
  const days = [...new Set(legs.map(l => madridDay(l.ref.start ?? new Date().toISOString())))];
  const gamesQ = useQueries({ queries: days.map(day => ({ queryKey: ['basket', 'games', day], queryFn: () => window.api.basket.games(day), staleTime: 60_000 })) });
  const gamesKey = gamesQ.map(q => q.dataUpdatedAt).join();
  // Los partidos del ticket, por jugar, con sus selecciones
  const games = useMemo(() => {
    const all = gamesQ.flatMap(q => q.data ?? []);
    const out: { game: BasketGame; legs: TicketPrice[] }[] = [];
    for (const l of legs) {
      const game = all.find(g => String(g.id) === String(l.ref.match));
      if (!game || game.state !== 'pre') continue;
      let row = out.find(x => x.game.id === game.id);
      if (!row) out.push(row = { game, legs: [] });
      row.legs.push({ key: l.ref.key, out: String(l.ref.out), odds: l.odds, selection: l.selection });
    }
    return out;
  }, [gamesKey, legs]); // eslint-disable-line react-hooks/exhaustive-deps

  const oddsQ = useQueries({
    queries: games.map(({ game }) => { const t = targetOfGame(game); return { queryKey: ['odds', t.sport, t.id], queryFn: () => window.api.odds.match(t.match, { quiet: true }), meta: oddsMeta(t.match), staleTime: 60_000 }; })
  });
  const sides = games.flatMap(({ game }) => (['away', 'home'] as const).map(side => ({ game, side })));
  const logsQ = useQueries({
    queries: sides.map(t => ({ queryKey: ['basket', 'teamLogs', t.game.league, t.game[t.side].id], queryFn: () => window.api.basket.teamLogs(t.game.league, t.game[t.side].id), staleTime: 15 * 60e3, retry: 1 }))
  });
  const leagues = [...new Set(games.map(g => g.game.league))];
  const pointsQ = useQueries({ queries: leagues.map(l => ({ queryKey: ['basket', 'leagueGames', l], queryFn: () => window.api.basket.leagueGames(l), staleTime: 5 * 60e3, retry: false })) });
  const injuriesQ = useQuery({ queryKey: ['basket', 'injuries'], queryFn: () => window.api.basket.injuries(), staleTime: 10 * 60_000, enabled: games.length > 0 });

  const loading = gamesQ.some(q => q.isLoading) || oddsQ.some(q => q.isLoading) || logsQ.some(q => q.isLoading) || pointsQ.some(q => q.isLoading) || injuriesQ.isLoading;
  const key = [oddsQ, logsQ, pointsQ].map(qs => qs.map(q => q.dataUpdatedAt).join()).join('|') + `|${injuriesQ.dataUpdatedAt}|${weights}`;
  const picks = useMemo(() => {
    if (loading) return [];
    const injuries = injuriesQ.data ?? [];
    const out: PlanPick[] = [];
    games.forEach(({ game, legs: mine }, i) => {
      const odds = withTicketOdds(oddsQ[i]?.data, mine);
      // El ganador, que el modelo no calcula: lo que dicen las casas
      for (const l of mine) {
        const w = l.key === 'moneyline|0||' ? houseWinner(oddsQ[i]?.data, l.out) : null;
        const team = l.out === 'a' ? game.away : game.home;
        if (w) out.push({ id: `house:${game.id}:${l.out}`, sport: 'basket', match: `basket:${game.id}`, event: `${game.away.name} @ ${game.home.name}`, league: String(game.league).toUpperCase(), title: `Gana ${team.name}`, start: tipOf(game),
          book: w.book, price: w.price, p: w.p, ev: w.p * w.price - 1, rel: OWN_REL, market: 'Ganador', selection: l.selection, side: l.out as 'a' | 'b', house: true, face: { name: team.name, logo: team.logo },
          ref: { sport: 'basket', match: game.id, key: l.key, out: l.out, start: tipOf(game) } });
      }
      const logsOf = (side: 'away' | 'home') => logsQ[sides.findIndex(t => t.game.id === game.id && t.side === side)]?.data;
      const la = logsOf('away'), lb = logsOf('home');
      for (const [side, data] of [['away', la], ['home', lb]] as const) if (data) out.push(...playerPicks(game, side, data, odds, injuries, { all: true }).map(basketPlanPick));
      const leagueData = pointsQ[leagues.indexOf(game.league)]?.data;
      if (leagueData) out.push(...teamPicksOf(game, leagueData, odds, la, lb, injuries).map(basketPlanPick));
    });
    return out;
  }, [key, games, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  return { picks, loading };
}
