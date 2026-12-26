import { describe, expect, it } from 'vitest';
import { blocked, pairOf, quoteOf, realLive } from './in-play';
import type { SlipLeg } from './types';

const start = '2026-12-26T20:00:00Z', t0 = +new Date(start), now = t0 + 90 * 60e3;
const match = { a: { name: 'Portland Trail Blazers', code: 'POR' }, b: { name: 'Washington Wizards', code: 'WSH' }, start, sport: 'basket' as const };
const leg = (at: number, more: Partial<SlipLeg> = {}): SlipLeg => ({
  sport: 'basket', event: 'POR @ WSH', league: 'NBA', market: 'Ganador', selection: 'Portland', odds: 1.34, status: 'pending', bookmaker: 'Winamax',
  ref: { sport: 'basket', match: 'nba:1', key: 'moneyline|0||', out: 'a', start }, live: { match, key: 'moneyline|0||', out: 'a', at, checked: true }, ...more
});

describe('realLive', () => {
  it('sólo la leída en juego hace menos de un minuto', () => {
    expect(realLive('Winamax', now - 59e3, start, now)).toBe(true);
    expect(realLive('Winamax', now - 60e3, start, now)).toBe(false);
    expect(realLive('Winamax', t0 - 1, start, t0 + 10e3)).toBe(false); // reciente, pero de antes de empezar
    expect(realLive('Bet365', now - 5e3, start, now)).toBe(false);
    expect(realLive('Winamax', undefined, start, now)).toBe(false);
  });
});

describe('blocked', () => {
  it('Portland a 1,34 de antes del partido no se puede usar en juego', () => {
    expect(blocked(leg(t0 - 5 * 60e3), true, now)).toBe(true);
    expect(blocked(leg(t0 - 5 * 60e3), false, now)).toBe(false);
  });
  it('una de directo vale un minuto', () => {
    expect(blocked(leg(now - 20e3), true, now)).toBe(false);
    expect(blocked(leg(now - 20e3), true, now + 41e3)).toBe(true);
  });
  it('sin comprobar o sin línea en la casa, tampoco', () => {
    const l = leg(now - 20e3);
    expect(blocked({ ...l, live: { ...l.live!, checked: false } }, true, now)).toBe(true);
    expect(blocked({ ...l, live: { ...l.live!, gone: true } }, true, now)).toBe(true);
  });
  it('lo que escribe el usuario, siempre', () => {
    const hand: SlipLeg = { event: 'A - B', league: 'L', market: 'Ganador', selection: 'A', odds: 2, status: 'pending' };
    expect(quoteOf(hand)).toBeNull();
    expect(blocked(hand, true, now)).toBe(false);
  });
});

describe('quoteOf', () => {
  it('lleva el partido, la hora, la casa y con qué volver a mirarla', () => {
    expect(quoteOf(leg(1))).toEqual({ sport: 'basket', match: 'nba:1', start, book: 'Winamax', live: { match, key: 'moneyline|0||', out: 'a' } });
  });
});

it('pairOf: el mismo partido en cualquier orden y con acentos', () => {
  expect(pairOf('tennis', 'Alejandro Davidovich', 'João Fonseca')).toBe(pairOf('tennis', 'Joao Fonseca', 'Alejandro Davidovich'));
});
