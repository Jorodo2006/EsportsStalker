import { describe, expect, it } from 'vitest';
import type { BasketGame, BasketSide } from './types';
import { planList, pointsOf, teamLabel } from './basket-list';

const side = (x: Partial<BasketSide> = {}): BasketSide => ({ id: '1', abbr: 'POR', name: 'Portland Trail Blazers', logo: '', score: null, record: '', ...x });
const game = (id: string, state: BasketGame['state'], hour: number): BasketGame => ({ id, league: 'nba', state, date: `2026-12-26T${String(hour).padStart(2, '0')}:00Z`, status: '', clock: '', home: side(), away: side() });

describe('planList', () => {
  it('destaca el que está en juego antes que el siguiente', () => {
    const p = planList([game('a', 'pre', 18), game('b', 'in', 17), game('c', 'in', 16), game('d', 'post', 1)]);
    expect(p.hero?.id).toBe('c');
    expect([p.live, p.next, p.done].map(l => l.map(g => g.id))).toEqual([['b'], ['a'], ['d']]);
  });
  it('sin ninguno en juego, el siguiente por hora aunque llegue desordenado', () => {
    const p = planList([game('tarde', 'pre', 22), game('pronto', 'pre', 19)]);
    expect(p.hero?.id).toBe('pronto');
    expect(p.next.map(g => g.id)).toEqual(['tarde']);
  });
  it('sólo terminados o nada: sin destacado', () => {
    expect(planList([game('a', 'post', 1)]).hero).toBeNull();
    expect(planList([]).hero).toBeNull();
  });
  it('compactas con más de 8', () => {
    const n = (k: number) => planList(Array.from({ length: k }, (_, i) => game(String(i), 'pre', i))).compact;
    expect([n(8), n(9)]).toEqual([false, true]);
  });
});

it('teamLabel: el apodo en la NBA y el nombre de siempre en Europa', () => {
  expect(teamLabel({ league: 'nba' }, side({ alt: ['Trail Blazers'] }))).toBe('Trail Blazers');
  expect(teamLabel({ league: 'euroleague' }, side({ name: 'Efes', alt: ['Anadolu Efes Istanbul'] }))).toBe('Efes');
  expect(teamLabel({ league: 'nbl' }, side({ alt: undefined }))).toBe('Portland Trail Blazers');
});

it('pointsOf: un marcador que falta no es un 0', () => {
  expect([null, '', ' ', 'x', '0', '114'].map(score => pointsOf(side({ score })))).toEqual([null, null, null, null, 0, 114]);
});
