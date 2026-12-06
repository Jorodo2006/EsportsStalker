import { describe, expect, it } from 'vitest';
import { NO_EV, builderCombos, comboLeg, crossCombos, legOf, returnOf } from './player-combos';
import type { FootballComboLeg } from './types';
import type { PlanPick } from './plan';

// Una línea de jugador: partido, jugador, cuota y probabilidad
const leg = (match: string, player: string, price: number, p: number, book = 'Winamax', extra: Partial<PlanPick> = {}): PlanPick => ({
  id: `${match}|${player}|${price}`, sport: 'football', match, event: match, league: 'LaLiga', title: `${player}: 2 o más remates`,
  start: '2026-12-06T20:00:00Z', book, price, p, ev: p * price - 1, rel: 70, selection: player, ...extra
});

describe('combinadas de jugadores', () => {
  it('cada selección con fiabilidad, valor y probabilidad mínimos', () => {
    expect(comboLeg(leg('m1', 'A', 1.5, 0.7))).toBe(true);
    expect(comboLeg(leg('m1', 'A', 8, 0.12))).toBe(false); // acierta poco
    expect(comboLeg(leg('m1', 'A', 1.5, 0.7, 'Winamax', { rel: 30 }))).toBe(false);
    expect(comboLeg(leg('m1', 'A', 1.5, 0.5))).toBe(false); // valor esperado de −25 %
    expect(comboLeg(leg('m1', 'A', 1.5, 0.5), NO_EV)).toBe(true); // sin el filtro de valor (cuotas de las casas)
    expect(comboLeg(leg('m1', 'A', 1.01, 0.9), NO_EV)).toBe(false); // menos de 1,10 nunca
  });

  it('sin filtro de valor salen combinadas aunque la casa cobre mucho, y se ve lo que devuelven de media', () => {
    const legs = ['m1', 'm2', 'm3', 'm4'].map((m, i) => leg(m, `J${i}`, 1.3, 0.55));
    expect(crossCombos(legs, 2)).toEqual([]);
    const c = crossCombos(legs, 2, 3, NO_EV);
    expect(c.length).toBeGreaterThan(0);
    expect(returnOf(c)!).toBeLessThan(1);
    expect(returnOf([])).toBeNull();
  });

  it('entre partidos: llega a la cuota, una por partido, de una sola casa y sin repetir partido entre opciones', () => {
    const legs = [
      leg('m1', 'A', 1.5, 0.7), leg('m1', 'B', 1.45, 0.72),
      leg('m2', 'C', 1.4, 0.74), leg('m3', 'D', 1.6, 0.65),
      leg('m4', 'E', 1.5, 0.68), leg('m5', 'F', 1.45, 0.7, 'Bet365')
    ];
    const combos = crossCombos(legs, 2);
    expect(combos.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const c of combos) {
      expect(c.price).toBeGreaterThanOrEqual(2);
      expect(new Set(c.legs.map(l => l.match)).size).toBe(c.legs.length);
      expect(new Set(c.legs.map(l => l.book)).size).toBe(1);
      expect(c.builder).toBe(false);
      for (const l of c.legs) { expect(seen.has(l.match)).toBe(false); seen.add(l.match); }
    }
    expect(combos[0].p).toBeCloseTo(combos[0].legs.reduce((a, l) => a * l.p, 1));
  });

  it('de un solo partido: jugadores distintos del mismo partido, nunca dos líneas del mismo jugador', () => {
    const legs = [
      leg('m1', 'A', 1.5, 0.7), leg('m1', 'A', 2.2, 0.5), leg('m1', 'B', 1.45, 0.72), leg('m1', 'C', 1.4, 0.74),
      leg('m2', 'D', 1.5, 0.68)
    ];
    const combos = builderCombos(legs, 2);
    expect(combos.length).toBe(1); // en m2 sólo hay un jugador
    const c = combos[0];
    expect(c.builder).toBe(true);
    expect(new Set(c.legs.map(l => l.match))).toEqual(new Set(['m1']));
    expect(new Set(c.legs.map(l => l.selection)).size).toBe(c.legs.length);
    expect(c.price).toBeGreaterThanOrEqual(2);
  });

  it('una línea del servidor: con la cuota de la casa, o con la justa del modelo y sin casa', () => {
    const l: FootballComboLeg = {
      match: 'laliga:1', date: '2026-12-06T20:00:00Z', league: 'laliga', leagueName: 'LaLiga', home: { id: '83', name: 'Barcelona', logo: '' }, away: { id: '86', name: 'Real Madrid', logo: '' },
      team: 'Barcelona', teamLogo: 'https://a.espncdn.com/x.png', player: 'Lamine Yamal', playerId: '1', starter: true, stat: 'shots', n: 2, p: 0.6, pModel: 0.6, hits: 7, played: 10,
      odds: { price: 1.8, book: 'Winamax' }
    };
    const a = legOf(l);
    expect(a.title).toBe('Lamine Yamal: 2 o más remates');
    expect([a.book, a.price]).toEqual(['Winamax', 1.8]);
    expect(a.ev).toBeCloseTo(0.08);
    expect(a.note).toBe('Barcelona · lo hizo en 7 de sus 10 últimos partidos · titular');
    expect(a.ref).toEqual({ sport: 'football', match: 'laliga:1', start: l.date, key: 'wmx|Realiza 2 o más remates|', out: 'yes' });
    const f = legOf(l, true);
    expect([f.book, f.price, f.ev]).toEqual(['', 1.67, 0]);
  });

  it('sin líneas que lleguen, nada', () => {
    expect(crossCombos([leg('m1', 'A', 1.2, 0.85)], 2)).toEqual([]);
    expect(builderCombos([leg('m1', 'A', 1.2, 0.85)], 2)).toEqual([]);
  });
});
