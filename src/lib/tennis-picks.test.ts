import { describe, expect, it } from 'vitest';
import { arrangeTennis, capOf } from './tennis-picks';
import type { TennisBoardPick } from './tennis-picks';

// Una línea de un partido con lo que miran las listas
const pick = (match: string, family: string, p: number): TennisBoardPick => ({
  id: `${match}:${family}`, title: family, market: family, selection: 'a', family, group: 'winner', scope: 'match', side: 'a', who: 'a', book: 'Winamax',
  price: 1 / p, p, pModel: p, pMarket: p, fair: 1 / p, ev: 0, rel: { score: 70 }, fav: true, match: { m: { id: match } }
} as unknown as TennisBoardPick);
const filters = { group: 'all' as const, scope: 'all' as const, minOdds: 1, onlyValue: false, order: 'p' as const };

describe('listas de tenis con pocos partidos', () => {
  it('con pocos partidos enseña más de cada uno; con muchos, dos', () => {
    expect([capOf(1), capOf(3), capOf(5), capOf(8), capOf(9), capOf(30)]).toEqual([8, 8, 4, 4, 2, 2]);
    // Dos partidos con seis tipos de apuesta probables cada uno: antes salían dos de cada uno en «Más fáciles»
    const all = ['m1', 'm2'].flatMap(m => ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'].map((f, i) => pick(m, f, 0.9 - i * 0.03)));
    const A = arrangeTennis(all, filters, false);
    const easy = A.easy.filter(x => x.match.m.id === 'm1');
    expect(easy.length).toBeGreaterThan(2);
    // Una por tipo de apuesta y partido con «Todo»
    expect(new Set(easy.map(x => x.family)).size).toBe(easy.length);
  });
});

describe('foco de la semana en tenis (focus.ts)', () => {
  // Una muy probable que paga poco y otra con valor
  const segura = { ...pick('m1', 'Ganador', 0.8), ev: -0.04, rel: { score: 70 } } as TennisBoardPick;
  const valor = { ...pick('m1', 'Hándicap', 0.5), ev: 0.06, rel: { score: 62 } } as TennisBoardPick;
  it('Equilibrado y «Más acierto» suben la probable; «Más beneficio», la de valor', () => {
    expect(arrangeTennis([segura, valor], filters, true).top?.family).toBe('Ganador');
    expect(arrangeTennis([segura, valor], filters, true, 'hit').top?.family).toBe('Ganador');
    expect(arrangeTennis([segura, valor], filters, true, 'value').top?.family).toBe('Hándicap');
  });
  it('con «Más beneficio» y nada con valor, no hay mejor opción', () => {
    expect(arrangeTennis([segura], filters, true, 'value').top).toBeNull();
  });
});
