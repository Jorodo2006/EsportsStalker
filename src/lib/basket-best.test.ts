// Las mejores de un partido: como mucho cinco, sin repetir jugador ni equipo, y aparte la que se aleja mucho de la casa
import { describe, expect, it } from 'vitest';
import { bestOf, canBeBig, isAgainst, isGood, isHigh, linkedPairs } from './basket-best';
import type { BasketPick } from './basket-picks';

const pick = (id: string, ev: number, over: Partial<BasketPick> = {}, who: string | null = id) => ({
  id, kind: who ? 'player' : 'team', p: 0.5, ev, pModel: 0.52, pMarket: 0.5, price: 2, rel: { score: 70 }, side: 'over', line: 10.5, who: who && { id: who, name: who }, game: { id: 'nba:1', home: { id: 'H' }, away: { id: 'A' } }, ...over
}) as unknown as BasketPick;
const ids = (l: BasketPick[]) => l.map(x => x.id);

describe('bestOf', () => {
  it('una por jugador, por equipo y para el total, la de más valor, y cinco como mucho', () => {
    const team = (id: string, ev: number, pointKind: 'home' | 'away' | 'total') => pick(id, ev, { pointKind }, null);
    const b = bestOf([pick('a1', 0.03, {}, 'a'), pick('a2', 0.05, {}, 'a'), team('t1', 0.08, 'total'), team('t2', 0.079, 'total'), { ...team('h', 0.04, 'home'), side: 'under' as const }, pick('b', 0.035), pick('c', 0.03), pick('d', 0.025)]);
    expect(b.top?.id).toBe('t1');
    expect(ids(b.rest)).toEqual(['a2', 'h', 'b', 'c']);
  });
  it('la que se aleja mucho de la casa no cuenta: sale aparte (doubt)', () => {
    const far = pick('lejos', 0.2, { pModel: 0.75, pMarket: 0.45 });
    expect(bestOf([far, pick('cerca', 0.03)])).toMatchObject({ top: { id: 'cerca' }, rest: [], doubt: [{ id: 'lejos' }] });
    expect([isGood(far), isGood(pick('cerca', 0.03))]).toEqual([false, true]);
    const only = bestOf([far, pick('casi', 0.01)]);
    expect([only.top?.id, ids(only.rest), ids(only.doubt)]).toEqual(['casi', [], ['lejos']]);
    // Ni con una dudosa del mismo jugador se tapa la buena; y sin valor o poco fiable no es dudosa, no sale
    const same = bestOf([{ ...far, who: { id: 'a', name: 'a' } } as BasketPick, pick('buena', 0.03, {}, 'a'), pick('f2', 0.01, { pModel: 0.75, pMarket: 0.45 }), pick('f3', 0.1, { pModel: 0.75, pMarket: 0.45, rel: { score: 40 } as BasketPick['rel'] })]);
    expect([same.top?.id, ids(same.rest), ids(same.doubt)]).toEqual(['buena', [], ['lejos']]);
  });
  it('Pelicans-Nets del 26-12-2026: Bey (68 % frente a 52,5 %) no pasa el límite y cuenta; Fears (69,6 % frente a 46,7 %) sí', () => {
    const b = bestOf([pick('bey', 0.031, { p: 0.573, pModel: 0.678, pMarket: 0.525, price: 1.8, rel: { score: 68 } as BasketPick['rel'] }), pick('fears', 0.06, { pModel: 0.696, pMarket: 0.467 })]);
    expect([b.top?.id, ids(b.rest), ids(b.doubt)]).toEqual(['bey', [], ['fears']]);
  });
  it('ninguna llega al 2 %: las que más se acercan, y ninguna cuenta como buena', () => {
    const b = bestOf([pick('x', -0.03), pick('y', 0.019), pick('z', -0.01)]);
    expect([b.top!.id, ...ids(b.rest)]).toEqual(['y', 'z', 'x']);
    expect([b.top!, ...b.rest].some(isGood)).toBe(false);
  });
  it('fuera las casas que no coinciden, las escaleras baratas y las de cálculo poco fiable con valor', () => {
    const b = bestOf([pick('sep', 0.1, { gap: 0.2 }), pick('esc', 0.06, { oneSided: true, price: 1.49 }), pick('floja', 0.09, { rel: { score: 42 } as BasketPick['rel'] }), pick('ok', 0.02)]);
    expect([b.top?.id, ...ids(b.rest)]).toEqual(['ok']);
    expect(bestOf([pick('esc', 0.06, { oneSided: true, price: 1.5 })]).top?.id).toBe('esc');
  });
  const pts = (id: string, ev: number, pointKind: 'home' | 'away' | 'total', over: Partial<BasketPick> = {}) => pick(id, ev, { pointKind, line: 110.5, ...over }, null);
  it('en grande, sólo cuotas entre 1,50 y 3 (incluidas); si ninguna cumple, sólo tarjetas y hasta cinco', () => {
    expect([1.49, 1.5, 3, 3.01].map(price => canBeBig(pick('x', 0.03, { price })))).toEqual([false, true, true, false]);
    expect([isHigh(pick('x', 0.03, { price: 3 })), isHigh(pick('x', 0.03, { price: 3.01 }))]).toEqual([false, true]);
    const b = bestOf([pick('alta', 0.11, { price: 3.75, p: 0.296 }), pick('normal', 0.03)]);
    expect([b.top?.id, ...ids(b.rest)]).toEqual(['normal', 'alta']);
    const none = bestOf(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => pick(id, 0.1 - i / 100, { price: 4, p: 0.27 })));
    expect(none.top).toBeNull();
    expect(ids(none.rest)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('con la proyección en contra, nunca en grande', () => {
    expect([isAgainst(pick('m', 0.1, { line: 224.5, mu: 215.5 })), isAgainst(pick('m', 0.1, { line: 224.5, mu: 230 })), isAgainst(pick('u', 0.1, { side: 'under', line: 10.5, mu: 12 })), isAgainst(pick('sin', 0.1))]).toEqual([true, false, true, false]);
    expect(bestOf([pick('contra', 0.1, { mu: 9 }), pick('favor', 0.03, { mu: 12 })]).top?.id).toBe('favor');
  });
  it('total, equipo y cuarto hacia el mismo lado: sólo la de más valor, también entre las que no llegan', () => {
    const b = bestOf([pts('total', 0.05, 'total'), pts('equipo', 0.04, 'home'), pts('cuarto', 0.08, 'away', { period: 'q1' }), pts('casi', 0.01, 'home'), pts('menos', 0.03, 'home', { side: 'under' })]);
    expect([b.top?.id, ...ids(b.rest)]).toEqual(['cuarto', 'menos']);
  });
  it('de total, equipo y cuarto, primero la que puede ir en grande aunque otra tenga más valor; si ninguna puede, la de más valor', () => {
    // El Hornets-Hawks del 26-12-2026: el total a 3,75 con la proyección en contra tapaba al primer cuarto
    const total = pts('total', 0.111, 'total', { price: 3.75, line: 224.5, mu: 215.5 }), hawks = pts('hawks', 0.024, 'home', { price: 1.95, mu: 112 });
    const all = (l: BasketPick[]) => { const b = bestOf(l); return [b.top?.id ?? null, ...ids(b.rest)]; };
    expect(all([total, pts('cuarto', 0.08, 'away', { price: 1.87, mu: 112 }), hawks])).toEqual(['cuarto']);
    expect(all([total, { ...hawks, price: 1.45 }])).toEqual([null, 'total']);
    // Una que no llega al 2 % no pasa por delante
    expect(all([total, { ...hawks, ev: 0.015 }])).toEqual([null, 'total']);
    // Entre jugadores y puntos sigue mandando el valor
    expect(all([pick('j', 0.05), pts('cuarto', 0.04, 'away')])).toEqual(['j', 'cuarto']);
  });
  it('avisa de las que van ligadas: puntos de su equipo o del partido con lo que anota un jugador, hacia el mismo lado', () => {
    const who = (teamId: string) => ({ id: 'j', name: 'j', teamId }) as BasketPick['who'];
    const t = pts('hawks', 0.05, 'home'), pares = (x: Partial<BasketPick>, b = t) => linkedPairs([b, pick('j', 0.03, { marketKey: 'pts', who: who('H'), ...x })]).length;
    expect([pares({}), pares({ side: 'under' }), pares({ marketKey: 'reb' }), pares({ who: who('A') }), pares({ who: who('A') }, pts('tot', 0.05, 'total'))]).toEqual([1, 0, 0, 0, 1]);
    expect(linkedPairs([pick('a', 0.1, { marketKey: 'pts' }), pick('b', 0.1, { marketKey: 'pts' })])).toEqual([]);
  });
  it('una con valor va antes que otra de la misma persona que no llega', () => {
    const b = bestOf([pick('a1', 0.02, {}, 'a'), pick('a2', 0.01, {}, 'a')]);
    expect([b.top?.id, ...ids(b.rest)]).toEqual(['a1']);
  });
});
