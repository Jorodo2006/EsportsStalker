import { describe, expect, it } from 'vitest';
import { ageText, isStale, withoutStale } from './book-age';
import type { MatchOdds } from './types';

const NOW = Date.parse('2026-12-01T18:00:00Z');
const odds = (bet365Age: number): MatchOdds => ({
  books: ['Winamax', 'Bet365'],
  sources: { Winamax: { ok: true, msg: '', ts: NOW - 10 * 60e3 }, Bet365: { ok: true, msg: '', ts: NOW - bet365Age } },
  markets: [
    { key: 'moneyline|0||', group: 'Ganador', period: 0, line: null, main: true, outcomes: [{ id: 'a', label: 'A', prices: { Winamax: 1.9, Bet365: 2.1 } }, { id: 'b', label: 'B', prices: { Winamax: 1.9, Bet365: 1.7 } }] },
    { key: 'total|0||200.5', group: 'Total', period: 0, line: 200.5, main: true, outcomes: [{ id: 'over', label: 'Más', prices: { Bet365: 1.9 } }] }
  ]
} as unknown as MatchOdds);

describe('Antigüedad de las cuotas de Bet365', () => {
  it('Bet365 de hace más de 3 h está vieja; las del lector nunca, por antiguas que sean', () => {
    expect(isStale(odds(4 * 3600e3), 'Bet365', NOW)).toBe(true);
    expect(isStale(odds(2 * 3600e3), 'Bet365', NOW)).toBe(false);
    expect(isStale(odds(4 * 3600e3), 'Winamax', NOW)).toBe(false);
  });
  it('para recomendar se quitan sus cuotas y los mercados que sólo tenía ella', () => {
    const o = withoutStale(odds(4 * 3600e3), NOW);
    expect(o.books).toEqual(['Winamax']);
    expect(o.markets.map(m => m.key)).toEqual(['moneyline|0||']);
    expect(o.markets[0].outcomes[0].prices).toEqual({ Winamax: 1.9 });
    const fresh = odds(3600e3);
    expect(withoutStale(fresh, NOW)).toBe(fresh);
  });
  it('se escribe en minutos u horas', () => {
    expect([ageText(30e3), ageText(25 * 60e3), ageText(3.4 * 3600e3)]).toEqual(['hace 1 min', 'hace 25 min', 'hace 3 h']);
  });
});
