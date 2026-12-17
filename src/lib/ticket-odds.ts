// Las selecciones de un ticket (Valorar una combinada) como si fueran cuotas leídas, en el navegador: el baloncesto se calcula aquí
// (playerPicks y teamPicks de basket-picks.ts), así que su línea del ticket se añade a las cuotas del partido antes de calcular. La
// misma idea que server/shared/ticket-lines.js: el modelo saca su probabilidad de los partidos de cada jugador y la cuota del ticket
// hace de casa. Sólo lo que no está leído: si una casa tiene esa selección, manda la suya. Pruebas en ticket-odds.test.ts
import type { MarketLine, MatchOdds } from './types';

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
