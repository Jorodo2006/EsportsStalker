// Las recomendaciones de baloncesto de unos partidos. Las calcula el servidor (server/services/basket/picks.js) con el modelo de
// src/lib/basket-day.ts: aquí sólo se piden y se les vuelve a poner su partido. book: calcular sólo con las cuotas de esa casa
import { useEffect, useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Absent, BasketPicksReply, SlimPick } from './basket-day';
import { matchOfGame } from './basket-day';
import type { BasketPick, PickBook } from './basket-picks';
import { ODDS_FALLBACK, oddsKey } from './odds-live';
import { basketPrediction, notifyStrong } from './predictions';
import type { BasketGame } from './types';

const STALE_MS = 6 * 3600e3;
const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const daysOf = (games: BasketGame[]) => [...new Set(games.map(g => madridDay(g.date)))].sort();
const NONE: BasketPicksReply = { picks: [], considered: 0, returning: [], backs: [], absents: [], games: {} };

export function useBasketPicks(games: BasketGame[], book: PickBook = 'all') {
  const ids = games.map(g => g.id), days = daysOf(games);
  const q = useQuery({
    queryKey: ['basket', 'picks', ids.join(), book],
    queryFn: () => window.api.basket.picks(ids, days, book),
    enabled: games.length > 0, staleTime: 60e3, refetchInterval: ODDS_FALLBACK, retry: 1,
    // Al cambiar de casa o de día, lo de antes se queda hasta que llega lo nuevo; se filtra por los partidos de ahora
    placeholderData: keepPreviousData,
    // Se vuelve a pedir cuando llega una lectura de cualquiera de estos partidos (lib/odds-live.ts)
    meta: { oddsKeys: games.map(g => oddsKey(matchOfGame(g))) }
  });
  const data = q.data ?? NONE;
  const out = useMemo(() => {
    const byId = new Map(games.map(g => [g.id, g]));
    const full = (p: SlimPick): BasketPick[] => { const game = byId.get(p.game); return game ? [{ ...p, game }] : []; };
    return {
      picks: data.picks.flatMap(full),
      // Las mejores de cada partido, que elige el servidor (basket-best.ts): sólo con las cuotas de todas las casas
      best: new Map(Object.entries(data.best ?? {}).map(([id, b]) => [id, { top: b.top && (full(b.top)[0] ?? null), rest: b.rest.flatMap(full), doubt: (b.doubt ?? []).flatMap(full) }])),
      returning: data.returning.flatMap(r => full(r.pick).map(pick => ({ pick, more: r.more }))),
      absents: data.absents.flatMap((a): Absent[] => { const game = byId.get(a.game); return game ? [{ ...a, game, rows: a.rows.map(r => ({ ...r, pick: r.pick ? full(r.pick)[0] ?? null : null })) }] : []; })
    };
  }, [data, games]);
  useEffect(() => { notifyStrong(out.picks.map(basketPrediction).filter(x => x != null)); }, [out.picks]);

  const now = Date.now(), of = (g: BasketGame) => data.games[g.id];
  const stamps = games.map(g => of(g)?.read ?? 0).filter(Boolean);
  return {
    ...out, considered: games.length ? data.considered : 0,
    loading: games.length > 0 && (q.isLoading || q.isPlaceholderData), failed: q.error,
    noOdds: games.filter(g => of(g) && !of(g).any && !of(g).wait),
    // Acaba de salir una baja y se están volviendo a leer sus cuotas (server/services/basket/bajas.js)
    waiting: games.flatMap(g => { const why = of(g)?.wait; return why ? [{ game: g, why }] : []; }),
    // Con una casa elegida: los partidos que tienen cuotas, pero no de ésa
    noBook: book === 'all' ? [] : games.filter(g => of(g)?.any && !of(g).book),
    stale: games.filter(g => { const t = of(g)?.read; return !!t && now - t > STALE_MS; }),
    age: stamps.length ? now - Math.max(...stamps) : null
  };
}

// Quién vuelve de baja en unos partidos (pantalla Noticias): se ve también sin cuenta, no es una recomendación
export function useBasketBacks(games: BasketGame[]) {
  const ids = games.map(g => g.id);
  return useQuery({ queryKey: ['basket', 'backs', ids.join()], queryFn: () => window.api.basket.backs(ids, daysOf(games)), enabled: games.length > 0, staleTime: 5 * 60e3, retry: 1 });
}
