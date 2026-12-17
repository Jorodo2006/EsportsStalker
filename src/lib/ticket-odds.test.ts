import { describe, expect, it } from 'vitest';
import { TICKET_BOOK, withTicketOdds } from './ticket-odds';
import { playerLines } from './basket-model';
import type { MatchOdds } from './types';

const READ: MatchOdds = { books: ['Winamax'], sources: {}, markets: [
  { key: 'player|Asistencias|rokas jokubaitis|4.5', group: 'Jugadores · Asistencias', period: 0, line: 4.5, main: true, outcomes: [{ id: 'over', label: 'Más', prices: { Winamax: 1.8 } }] }
] };

describe('withTicketOdds', () => {
  it('no toca lo leído y añade lo que falta con la cuota del ticket', () => {
    const r = withTicketOdds(READ, [
      { key: 'player|Asistencias|rokas jokubaitis|4.5', out: 'over', odds: 1.74 },
      { key: 'player|Rebotes|robert williams|4.5', out: 'over', odds: 1.6 }
    ]);
    expect(r.markets[0].outcomes[0].prices).toEqual({ Winamax: 1.8 });
    expect(r.markets[1]).toMatchObject({ line: 4.5, outcomes: [{ id: 'over', prices: { [TICKET_BOOK]: 1.6 } }] });
    expect(READ.markets).toHaveLength(1);
  });
  it('sin cuotas leídas, la línea del ticket la encuentra el analizador del jugador', () => {
    const r = withTicketOdds(undefined, [{ key: 'player|Triples anotados|donovan mitchell|1.5', out: 'over', odds: 1.4 }]);
    expect(playerLines(r, 'Donovan Mitchell')['Triples anotados']).toEqual([{ line: 1.5, over: 1.4, overBook: TICKET_BOOK, books: { [TICKET_BOOK]: { over: 1.4 } } }]);
  });
});
