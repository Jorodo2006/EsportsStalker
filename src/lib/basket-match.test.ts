import { describe, expect, it } from 'vitest';
import { duel, keyRows, mainIndex, spreadsOf, teamGroups, totalsOf, winnerOf } from './basket-match';
import type { BasketTeamInfo, MatchOdds } from './types';

const team = (pf: number | null, pa: number | null, stats: Record<string, string> = {}) =>
  ({ standing: { pf, pa }, stats: Object.entries(stats).map(([label, value]) => ({ label, value })) }) as unknown as BasketTeamInfo;
const mk = (key: string, line: number | null, x: Record<string, Record<string, number>>) => ({ key, line, group: key, period: 0, main: true, outcomes: Object.entries(x).map(([id, prices]) => ({ id, label: id, prices })) });
const odds = (markets: unknown[], sources = {}) => ({ markets, books: ['Winamax', 'Bet365'], sources }) as unknown as MatchOdds;

describe('los dos equipos', () => {
  it('gana el que anota más, y el que encaja menos', () => {
    expect(duel('Anotados', 112.9, 108.9)).toMatchObject({ win: 'a' });
    const d = duel('Encajados', 110.4, 115.1, { better: 'low' });
    expect(d.win).toBe('a'); expect(d.diff).toBeCloseTo(-4.7);
  });
  it('sin un dato no hay ganador, ni diferencia, ni barra', () => {
    const d = duel('Rebotes', null, 42);
    expect(d).toMatchObject({ a: null, win: null, diff: null }); expect(d.share.a).toBe(0);
  });
  it('si se ven iguales, nadie va mejor', () => expect(duel('Rebotes', 42.01, 42.04).win).toBeNull());
  it('las posesiones no son mejores ni peores', () => expect(duel('Posesiones', 102, 99, { better: 'none' }).win).toBeNull());
  it('las barras van desde cero con la misma escala', () => { const { share } = duel('x', 100, 50); expect(share.a).toBeCloseTo(2 * share.b); });
  it('sin estadísticas de equipo (NBL) quedan los puntos', () => {
    const a = team(95.6, 96.5), b = team(92, null);
    expect(keyRows(a, b).map(r => r.label)).toEqual(['Anotados', 'Encajados']);
    expect(teamGroups(a, b).map(g => g.title)).toEqual(['Puntos']);
    expect(teamGroups(a, b)[0].rows[2].b).toBeNull();
  });
});

describe('las cuotas', () => {
  it('la mejor de cada lado y la probabilidad sin margen', () => {
    const w = winnerOf(odds([mk('moneyline|0||', null, { a: { Winamax: 1.44, Betway: 1.4 }, b: { Winamax: 2.9 } })]))!;
    expect(w.sides[0].best).toMatchObject({ book: 'Winamax', price: 1.44 }); expect(w.prob).toBeCloseTo(1 / 1.44 / (1 / 1.44 + 1 / 2.9), 1);
  });
  it('si falta un lado, nada', () => expect(winnerOf(odds([mk('moneyline|0||', null, { a: { Winamax: 1.44 }, b: {} })]))).toBeNull());
  it('una de Bet365 de hace horas no es la mejor', () => {
    const w = winnerOf(odds([mk('moneyline|0||', null, { a: { Winamax: 1.4, Bet365: 1.6 }, b: { Winamax: 2.9 } })], { Bet365: { ts: Date.now() - 5 * 3600e3 } }))!;
    expect(w.sides[0].best.book).toBe('Winamax'); expect(w.sides[0].prices).toHaveLength(2);
  });
  it('totales por orden y el más igualado de principal; hándicaps, los tres más igualados', () => {
    const o = odds([mk('total|0||224.5', 224.5, { over: { W: 2 }, under: { W: 1.8 } }), mk('total|0||222.5', 222.5, { over: { W: 1.9 }, under: { W: 1.9 } }), mk('total|1||110.5', 110.5, { over: { W: 1.9 }, under: { W: 1.9 } }),
      ...[-9.5, -6.5, -5.5, -4.5].map((l, i) => mk(`spread|0||${l}`, l, { a: { W: 2.6 - i * 0.3 }, b: { W: 1.5 + i * 0.2 } }))]);
    const t = totalsOf(o); expect(t.map(x => x.line)).toEqual([222.5, 224.5]); expect(mainIndex(t)).toBe(0);
    expect(spreadsOf(o)).toHaveLength(3); expect(spreadsOf(o).some(x => x.line === -9.5)).toBe(false);
  });
});
