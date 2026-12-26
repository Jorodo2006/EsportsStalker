import { describe, expect, it } from 'vitest';
import { VALUE_MARK, allLists, bestTier, canGreen, filterText, headline, relNote, scaleOf, valueAt } from './basket-all';
import type { BasketPick, PickFilters } from './basket-picks';

const pick = (id: string, p: number, ev: number, rel = 70, price = 2) => ({
  id, kind: 'player', p, ev, pModel: p, pMarket: p, price, rel: { score: rel }, side: 'over', line: 10.5, group: 'pts', marketKey: 'pts', who: { id, name: id }, game: { id: 'nba:1' }
}) as unknown as BasketPick;
const F: PickFilters = { group: 'all', side: 'all', line: null, minOdds: 1.5, onlyValue: false };
const ids = (l: BasketPick[]) => l.map(x => x.id);

describe('allLists', () => {
  const l = [pick('a', 0.6, 0.01), pick('b', 0.62, 0.05), pick('c', 0.5, 0.03, 48), pick('d', 0.3, 0.09, 42), pick('e', 0.65, 0.03, 60, 1.3)];
  it('la mejor va en su lista y en su puesto por valor', () => {
    const r = allLists(l, F);
    expect([ids(r.lists.easy), ids(r.lists.mid), ids(r.lists.hard)]).toEqual([['b', 'a'], ['c'], ['d']]);
  });
  it('el título cuenta las mismas que deja «Sólo con valor»: 2 % o más y fiabilidad de 45 o más', () => {
    expect(allLists(l, F).good).toBe(2);
    expect(ids(allLists(l, { ...F, onlyValue: true }).cards)).toEqual(['b', 'c']);
  });
});

it('la dudosa va en far: ni en las listas, ni en el título, ni verde', () => {
  const d = { ...pick('d', 0.6, 0.2), pModel: 0.75, pMarket: 0.45 } as BasketPick, r = allLists([d, pick('a', 0.6, 0.01)], F);
  expect([r.good, r.count, ids(r.far), [...r.lists.easy, ...r.lists.mid, ...r.lists.hard].length]).toEqual([0, 1, ['d'], 1]);
  expect(canGreen(d)).toBe(false);
  expect(headline(allLists([d], F), 'all', true, 1.5)).toEqual({ title: 'Hoy ninguna sale a cuenta', sub: 'Sólo quedan líneas en las que el modelo y la casa no coinciden.' });
});

describe('headline', () => {
  const h = (l: BasketPick[], book: 'all' | 'Winamax' = 'Winamax', today = true) => headline(allLists(l, F), book, today, 1.5);
  it('ninguna, una o varias', () => {
    expect(h([pick('a', 0.6, -0.008), pick('b', 0.5, -0.03)])).toEqual({ title: 'Hoy ninguna de Winamax sale a cuenta', sub: 'La mejor de las 2 se queda en −0,8 %. Hace falta un +2 %.' });
    expect(h([pick('a', 0.6, 0.054)])).toEqual({ title: '1 de Winamax sale a cuenta', sub: 'La mejor llega a +5,4 %. El mínimo es +2 %.' });
    expect(h([pick('a', 0.6, 0.054), pick('b', 0.6, 0.02)], 'all').title).toBe('2 salen a cuenta');
  });
  it('mañana no es «hoy», y sin líneas no se inventa un valor', () => {
    expect(h([pick('a', 0.6, -0.01)], 'all', false).title).toBe('Ninguna sale a cuenta');
    expect(h([]).sub).toBe('No hay ninguna línea que pague 1,50 o más.');
  });
  it('con valor pero poco fiable, lo dice en vez de contradecirse', () => expect(h([pick('a', 0.6, 0.08, 42)])).toEqual({ title: 'Hoy ninguna de Winamax sale a cuenta', sub: 'Hay una que pasa del +2 %, pero con un cálculo poco fiable.' }));
});

it('relNote: justa de 45 a 54, baja por debajo', () => expect([44, 45, 48, 54, 55].map(score => relNote({ rel: { score }, ev: -0.01 } as BasketPick))).toEqual(['Fiabilidad baja (44)', 'Fiabilidad justa: 45', 'Fiabilidad justa: 48', 'Fiabilidad justa: 54', null]));
it('fiabilidad baja con valor: dice que es por eso, y su barra no tiene verde', () => {
  expect(relNote(pick('a', 0.6, 0.036, 41))).toBe('Fiabilidad baja (41): por eso no la recomendamos');
  expect([41, 45, 70].map(r => canGreen(pick('a', 0.6, 0.036, r)))).toEqual([false, true, true]);
  expect(canGreen(pick('a', 0.6, -0.05))).toBe(true); // le falta valor, no fiabilidad
});
it('bestTier: la lista con la de más valor de las que salen a cuenta', () => {
  expect(bestTier(allLists([pick('a', 0.6, 0.03), pick('b', 0.5, 0.05), pick('c', 0.3, 0.09, 42)], F).lists)).toBe('mid');
  expect(bestTier(allLists([pick('a', 0.6, 0.01), pick('c', 0.3, 0.09, 42)], F).lists)).toBeNull();
});
it('valueAt: el 2 % cae en la marca y nada por debajo llega al verde', () => {
  expect(valueAt(0.02)).toBe(VALUE_MARK);
  expect(valueAt(0.019)).toBeLessThan(VALUE_MARK);
  expect([valueAt(-0.5), valueAt(0.5)]).toEqual([3, 97]);
});
it('filterText', () => {
  expect(filterText(F, 'Winamax')).toBe('Winamax, desde 1,50');
  expect(filterText({ ...F, side: 'under', line: 8.5, onlyValue: true }, 'all')).toBe('todas las casas, desde 1,50, sólo menos, línea 8,5, sólo con valor');
});
it('scaleOf: todas en la misma escala, desde cero', () => {
  const x = scaleOf([5, 10, null, 8.5]);
  expect(x(5) * 2).toBeCloseTo(x(10));
  expect(x(10)).toBeLessThan(1);
});
