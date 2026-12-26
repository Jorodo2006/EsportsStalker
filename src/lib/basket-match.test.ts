import { describe, expect, it } from 'vitest';
import { duel, keyRows, mainIndex, spreadsOf, styleOf, teamGroups, totalsOf, winnerOf } from './basket-match';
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

it('si dos casas empatan en la mejor cuota, las dos son la mejor; una lectura vieja, no', () => {
  const m = mk('moneyline|0||', null, { a: { Winamax: 1.91, Betway: 1.909, Bet365: 1.8 }, b: { Winamax: 1.95, Betway: 1.9 } });
  expect(winnerOf(odds([m]))!.sides.map(s => s.bests.map(p => p.book))).toEqual([['Winamax', 'Betway'], ['Winamax']]);
  const old = mk('moneyline|0||', null, { a: { Winamax: 1.9, Bet365: 1.9 }, b: { Winamax: 1.9 } });
  expect(winnerOf(odds([old], { Bet365: { ts: Date.now() - 9 * 3600e3 } }))!.sides[0].bests.map(p => p.book)).toEqual(['Winamax']);
});

describe('Winamax primero, y las dos cuotas de la misma casa', () => {
  it('manda Winamax aunque otra pague más, que sigue saliendo para comparar', () => {
    const w = winnerOf(odds([mk('spread|0||-8.5', -8.5, {}), mk('moneyline|0||', null, { a: { Betway: 1.5, Winamax: 1.45 }, b: { Betway: 2.7, Winamax: 2.9 } })]))!;
    expect(w.book).toBe('Winamax'); expect(w.prob).toBeCloseTo(2.9 / (1.45 + 2.9));
    expect(w.sides[0].prices.map(p => p.book)).toEqual(['Winamax', 'Betway']); expect(w.sides[0].best.book).toBe('Betway');
  });
  it('con un solo lado en Winamax, la otra casa entera; sin ninguna con los dos, nada', () => {
    expect(winnerOf(odds([mk('moneyline|0||', null, { a: { Winamax: 1.6, Betway: 1.5 }, b: { Betway: 2.6 } })]))).toMatchObject({ book: 'Betway' });
    expect(winnerOf(odds([mk('moneyline|0||', null, { a: { Winamax: 1.6 }, b: { Betway: 2.6 } })]))).toBeNull();
  });
  it('la línea principal y los hándicaps, antes los de Winamax', () => {
    const l = (n: number, book: string, o: number, u: number) => mk(`total|0||${n}`, n, { over: { [book]: o }, under: { [book]: u } });
    const t = totalsOf(odds([l(218.5, 'Betway', 1.9, 1.9), l(222.5, 'Winamax', 1.8, 2)])); expect(t[mainIndex(t)].line).toBe(222.5);
    const h = (n: number, book: string) => mk(`spread|0||${n}`, n, { a: { [book]: 1.9 }, b: { [book]: 1.9 } });
    expect(spreadsOf(odds([h(-8.5, 'Betway'), h(-7.5, 'Winamax'), h(-6.5, 'Winamax'), h(-5.5, 'Winamax')])).map(x => x.line)).toEqual([-7.5, -6.5, -5.5]);
  });
});

it('ritmo, ataque y defensa en frases', () => {
  const t = (p: string, o: string, d: string) => team(1, 1, { Posesiones: p, 'Rating ofensivo': o, 'Rating defensivo': d });
  expect(styleOf(t('102,2', '110,4', '108'), t('99,7', '109,3', '115,5'), ['Trail Blazers', 'Wizards'])).toEqual([
    'Juega más rápido: Trail Blazers, con 2,5 ataques más por partido.', 'En ataque están igualados.', 'Mejor defensa: Trail Blazers, encaja 7,5 puntos menos cada 100 ataques.']);
  expect(styleOf(team(1, 1), t('99', '109', '115'), ['A', 'B'])).toEqual([]);
});
