// Las selecciones de un ticket (Valorar una combinada) como si fueran cuotas leídas, en el navegador: el baloncesto se calcula aquí
// (playerPicks y teamPicks de basket-picks.ts), así que su línea del ticket se añade a las cuotas del partido antes de calcular. La
// misma idea que server/shared/ticket-lines.js: el modelo saca su probabilidad de los partidos de cada jugador y la cuota del ticket
// hace de casa. Sólo lo que no está leído: si una casa tiene esa selección, manda la suya. Pruebas en ticket-odds.test.ts
import type { MarketLine, MatchOdds } from './types';
import { withoutStale } from './book-age';
import { devigBooks } from './value';

export const TICKET_BOOK = 'Ticket';
export interface TicketPrice { key: string; out: string; odds: number; selection?: string }

export function withTicketOdds(odds: MatchOdds | undefined, legs: TicketPrice[]): MatchOdds {
  const markets: MarketLine[] = (odds?.markets ?? []).map(l => ({ ...l, outcomes: l.outcomes.map(o => ({ ...o, prices: { ...o.prices } })) }));
  for (const x of legs) {
    if (!(x.odds > 1)) continue;
    let line = markets.find(l => l.key === x.key);
    if (!line) {
      const [, per, , raw = ''] = x.key.split('|');
      const v = raw === '' ? NaN : Number(raw);
      line = { key: x.key, group: '', period: Number(per) || 0, line: Number.isFinite(v) ? v : null, main: true, outcomes: [] };
      markets.push(line);
    }
    const o = line.outcomes.find(y => String(y.id) === x.out);
    if (o && Object.values(o.prices).some(v => v > 1)) continue;
    if (o) o.prices[TICKET_BOOK] = x.odds;
    else line.outcomes.push({ id: x.out, label: x.selection || x.out, prices: { [TICKET_BOOK]: x.odds } });
  }
  return { books: [...new Set([...(odds?.books ?? []), TICKET_BOOK])], markets, sources: odds?.sources ?? {} };
}

// El ganador de un partido de baloncesto no lo calcula el modelo, pero las casas lo dan siempre: su probabilidad sin el margen (con las dos
// cuotas de cada casa) y la mejor cuota leída. Así no hay que preguntar cuánto paga. No dice si hay valor: es lo que cree la casa
export function houseWinner(odds: MatchOdds | undefined, out: string, now = Date.now()): { p: number; price: number; book: string } | null {
  if (!odds || (out !== 'a' && out !== 'b')) return null;
  const line = withoutStale(odds, now).markets.find(l => l.key === 'moneyline|0||');
  const of = (id: string) => line?.outcomes.find(o => String(o.id) === id)?.prices ?? {};
  const mine = of(out), other = of(out === 'a' ? 'b' : 'a');
  // Sólo casas con los dos lados: con uno habría que suponer el margen
  const books = Object.keys(mine).filter(b => b !== TICKET_BOOK && mine[b] > 1 && other[b] > 1);
  if (!books.length) return null;
  const p = devigBooks(books.map(b => ({ over: mine[b], under: other[b] }))).over!;
  const book = books.reduce((a, b) => (mine[b] > mine[a] ? b : a));
  return { p, price: mine[book], book };
}
