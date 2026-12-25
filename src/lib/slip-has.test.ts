import { describe, expect, it } from 'vitest';
import { inSlip, sameLeg, sidesInSlip } from './slip-has';
import type { SlipLeg } from './types';

const leg = (o: Partial<SlipLeg> = {}): SlipLeg => ({
  sport: 'basket', event: 'Knicks - Spurs', market: 'Ganador', selection: 'Knicks', bookmaker: 'Winamax', odds: 1.8, status: 'pending',
  ref: { sport: 'basket', match: 'nba:1', key: 'moneyline|0||', out: 'a' }, ...o
} as SlipLeg);

describe('cuotas que ya están en el cupón', () => {
  it('se marca sólo la casilla de su casa, pero es la misma selección en todas', () => {
    expect(inSlip([leg()], leg())).toBe(true);
    expect(inSlip([leg()], leg({ bookmaker: 'Betway' }))).toBe(false);
    expect(sameLeg(leg(), leg({ bookmaker: 'Betway' }))).toBe(true);
  });
  it('se reconoce aunque el mercado esté escrito de otra forma, y nunca la de otro partido, línea o lado', () => {
    const ref = leg().ref!;
    expect(sameLeg(leg(), leg({ market: 'Ganador del partido' }))).toBe(true);
    for (const r of [{ ...ref, match: 'nba:2' }, { ...ref, key: 'total|0||220.5' }, { ...ref, out: 'b' }]) {
      expect(sameLeg(leg(), leg({ selection: 'otra', ref: r } as Partial<SlipLeg>))).toBe(false);
    }
    expect(sameLeg(leg({ ref: undefined }), leg({ ref: undefined, selection: 'Spurs' }))).toBe(false);
  });
  it('en las tarjetas, los lados del ganador de ese partido', () => {
    expect(sidesInSlip([leg(), leg({ ref: { ...leg().ref!, key: 'total|0||220.5', out: 'over' } } as Partial<SlipLeg>)], 'basket', 'nba:1')).toEqual(['a']);
    expect(sidesInSlip([leg()], 'basket', 'nba:2')).toEqual([]);
  });
});
