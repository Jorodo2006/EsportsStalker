import { describe, expect, it } from 'vitest';
import { houseWinner, TICKET_BOOK, withTicketOdds } from './ticket-odds';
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

describe('houseWinner', () => {
  const odds = (prices: [Record<string, number>, Record<string, number>], sources = {}): MatchOdds => ({ books: ['Winamax', 'Betway', 'Bet365'], sources,
    markets: [{ key: 'moneyline|0||', group: '', period: 0, line: null, main: true, outcomes: [{ id: 'a', label: 'DAL', prices: prices[0] }, { id: 'b', label: 'GS', prices: prices[1] }] }] });
  it('la probabilidad de las casas sin su margen y la mejor cuota', () => {
    const w = houseWinner(odds([{ Winamax: 1.9, Betway: 1.95 }, { Winamax: 1.9, Betway: 1.85 }]), 'a')!;
    expect(w.p).toBeCloseTo(0.4934, 3);
    expect([w.price, w.book]).toEqual([1.95, 'Betway']);
    expect(w.p + houseWinner(odds([{ Winamax: 1.9, Betway: 1.95 }, { Winamax: 1.9, Betway: 1.85 }]), 'b')!.p).toBeCloseTo(1, 9);
  });
  it('sin los dos lados, con Bet365 vieja o con sólo la del ticket, nada: se pregunta', () => {
    expect(houseWinner(odds([{ Winamax: 1.9 }, {}]), 'a')).toBeNull();
    expect(houseWinner(odds([{ Ticket: 2 }, { Ticket: 2 }]), 'a')).toBeNull();
    expect(houseWinner(odds([{ Bet365: 1.9 }, { Bet365: 1.9 }], { Bet365: { ok: true, msg: '', ts: 1 } }), 'a')).toBeNull();
    expect(houseWinner(undefined, 'a')).toBeNull();
  });
});
