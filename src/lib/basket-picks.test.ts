// Recomendaciones de baloncesto con una sola casa: la cuota y la probabilidad de la casa salen sólo de ella, y lo que no tiene no sale
import { describe, expect, it } from 'vitest';
import { arrangePicks, bestPicks, farLeftOut, hasValue, isGood, onlyBook, pickVerdict, type BasketPick } from './basket-picks';
import type { MatchOdds } from './types';

// Una línea con lo justo para ordenar
const pick = (id: string, p: number, ev: number, pModel: number, pMarket: number, rel = 70) => ({
  id, kind: 'player', p, ev, pModel, pMarket, price: (1 + ev) / p, rel: { score: rel }, group: 'pts', side: 'over', line: 10.5, marketKey: 'pts', who: { id, name: id }, game: { id: 'nba:1' }
}) as unknown as BasketPick;
const ALL = { group: 'all', side: 'all', line: null, minOdds: 1.2, onlyValue: false } as const;

const odds: MatchOdds = {
  books: ['Winamax', 'Betway'],
  sources: {},
  markets: [
    { key: 'total|0||220.5', group: 'Total de puntos', period: 0, line: 220.5, main: true, outcomes: [
      { id: 'over', label: 'Más de 220.5', prices: { Winamax: 1.85, Betway: 1.95 } },
      { id: 'under', label: 'Menos de 220.5', prices: { Winamax: 1.95, Betway: 1.85 } }
    ] },
    { key: 'player|Puntos|nikola jokic|27.5', group: 'Puntos · Nikola Jokic', period: 0, line: 27.5, main: false, outcomes: [
      { id: 'over', label: 'Más de 27.5', prices: { Betway: 1.9 } },
      { id: 'under', label: 'Menos de 27.5', prices: { Betway: 1.9 } }
    ] }
  ]
};

describe('onlyBook', () => {
  it('deja sólo las cuotas de esa casa', () => {
    const w = onlyBook(odds, 'Winamax');
    expect(w.books).toEqual(['Winamax']);
    expect(w.markets.map(m => m.key)).toEqual(['total|0||220.5']); // la línea de Jokic sólo la tiene Betway
    expect(w.markets[0].outcomes.map(o => o.prices)).toEqual([{ Winamax: 1.85 }, { Winamax: 1.95 }]);
  });
  it('con Betway salen las dos líneas, con sus cuotas', () => {
    const b = onlyBook(odds, 'Betway');
    expect(b.markets.map(m => m.key)).toEqual(['total|0||220.5', 'player|Puntos|nikola jokic|27.5']);
    expect(b.markets[0].outcomes[0].prices).toEqual({ Betway: 1.95 });
  });
  it('con las dos, tal cual (el mismo objeto: no se recalcula nada)', () => {
    expect(onlyBook(odds, 'all')).toBe(odds);
  });
});

describe('la mejor opción y la que más valor tiene', () => {
  const near = pick('cerca', 0.52, 0.024, 0.55, 0.51), far = pick('lejos', 0.45, 0.154, 0.62, 0.38);
  it('la que se aleja mucho de la casa va aparte, no cuenta en ninguna lista, y se dice', () => {
    const a = arrangePicks([near, far], ALL);
    expect(a.top?.id).toBe('cerca');
    expect(a.over).toEqual({ ev: 0.154, far: true });
    expect([a.far.map(x => x.id), a.easy.length + a.mid.length + a.hard.length, a.count, a.withValue, a.bestEv]).toEqual([['lejos'], 0, 1, 1, 0.024]);
    expect([pickVerdict(far), hasValue(far), isGood(far)]).toEqual(['PASS', false, false]);
    expect(arrangePicks([near, far], { ...ALL, onlyValue: true }).far).toEqual([]);
  });
  it('si la destacada es la de más valor, no hay nada que explicar', () => {
    expect(arrangePicks([near, pick('otra', 0.5, 0.01, 0.52, 0.5)], ALL).over).toBeNull();
  });
  it('en la banda de las próximas 24 h cuenta las que se quedan fuera', () => {
    const shown = bestPicks([near, far], 1.2, 4);
    expect(shown.map(x => x.id)).toEqual(['cerca']);
    expect(farLeftOut([near, far], 1.2, shown)).toBe(1);
    expect(farLeftOut([near], 1.2, shown)).toBe(0);
  });
});
