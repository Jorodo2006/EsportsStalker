// Carteleras de MMA (mma-cards.ts): los días que coge cada una y con cuál se abre la pantalla
import { describe, expect, it } from 'vitest';
import type { MmaCard } from './types';
import { cardDaysText, cardTitle, defaultCard } from './mma-cards';

const card = (o: Partial<MmaCard>): MmaCard => ({
  key: 'ufc|1', org: 'ufc', orgName: 'UFC', event: 'UFC 335: Oliveira vs. Lopes', day: '2026-12-13',
  first: '2026-12-12T22:00Z', last: '2026-12-13T02:00Z', count: 13, live: 0, done: 0, ...o
});

describe('días de una cartelera', () => {
  it('la de la UFC en América coge el sábado y el domingo', () => {
    expect(cardDaysText(card({}))).toBe('sáb 12 – dom 13 dic');
  });
  it('una en Europa, un solo día', () => {
    expect(cardDaysText(card({ first: '2026-12-12T17:00Z', last: '2026-12-12T21:00Z', day: '2026-12-12' }))).toBe('sáb 12 dic');
  });
  it('cambiando de mes se dicen los dos meses', () => {
    expect(cardDaysText(card({ first: '2026-12-31T22:30Z', last: '2027-01-01T03:00Z', day: '2027-01-01' }))).toBe('jue 31 dic – vie 1 ene');
  });
  it('WOW no da la hora: su día', () => {
    expect(cardDaysText(card({ org: 'wow', first: '2026-12-20', last: '2026-12-20', day: '2026-12-20' }))).toBe('dom 20 dic');
  });
});

describe('título y cartelera con la que se entra', () => {
  it('parte el nombre del evento', () => {
    expect(cardTitle('UFC 335: Oliveira vs. Lopes')).toEqual({ title: 'UFC 335', main: 'Oliveira vs. Lopes' });
    expect(cardTitle('PFL Dubai')).toEqual({ title: 'PFL Dubai', main: '' });
  });
  it('la que está en juego y, si no, la próxima', () => {
    const past = card({ key: 'a', first: '2026-12-05T22:00Z', last: '2026-12-06T02:00Z' });
    const next = card({ key: 'b' });
    const now = Date.parse('2026-12-10T12:00Z');
    expect(defaultCard([past, next], now)?.key).toBe('b');
    expect(defaultCard([{ ...past, live: 2 }, next], now)?.key).toBe('a');
    expect(defaultCard([past], now)?.key).toBe('a');
  });
});
