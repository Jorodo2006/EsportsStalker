// Antigüedad de las cuotas de cada casa. Las de Winamax y Betway las lee el lector cada pocos minutos; las de Bet365 llegan de
// OddsPapi unas pocas veces al día (server/services/odds/oddspapi-sync.js) y pueden tener horas. Una de Bet365 de más de 3 h no
// cuenta como la mejor en el comparador ni en las recomendaciones (en el servidor, getMatchOdds con fresh; aquí, las de
// baloncesto: basket/picks.js usa este mismo fichero). Puro: pruebas en book-age.test.ts
import type { MatchOdds } from './types';

export const SLOW_BOOKS = ['Bet365'];
export const STALE_MS = 3 * 3600e3;

// Hace cuánto se leyó una casa (ms), si se sabe
export const ageOf = (odds: Pick<MatchOdds, 'sources'> | undefined, book: string, now = Date.now()) => {
  const ts = odds?.sources?.[book]?.ts;
  return ts ? Math.max(0, now - ts) : null;
};
// Una casa de las que se leen pocas veces, leída hace más de 3 h
export const isStale = (odds: Pick<MatchOdds, 'sources'> | undefined, book: string, now = Date.now()) => {
  if (!SLOW_BOOKS.includes(book)) return false;
  const a = ageOf(odds, book, now);
  return a != null && a > STALE_MS;
};
// «hace 25 min», «hace 3 h»
export const ageText = (ms: number) => {
  const m = Math.round(ms / 60e3);
  return m < 60 ? `hace ${Math.max(1, m)} min` : `hace ${Math.round(m / 60)} h`;
};

// Las cuotas sin las de las casas viejas (para recomendar). Si no hay ninguna vieja, el mismo objeto
export function withoutStale(odds: MatchOdds, now = Date.now()): MatchOdds {
  const stale = (odds.books ?? []).filter(b => isStale(odds, b, now));
  if (!stale.length) return odds;
  const markets = odds.markets
    .map(m => ({ ...m, outcomes: m.outcomes.map(o => ({ ...o, prices: Object.fromEntries(Object.entries(o.prices).filter(([b]) => !stale.includes(b))) })) }))
    .filter(m => m.outcomes.some(o => Object.keys(o.prices).length));
  return { ...odds, books: odds.books.filter(b => !stale.includes(b)), markets };
}
