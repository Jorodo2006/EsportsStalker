import { describe, expect, it } from 'vitest';
import { draftOf, joinLegs, judge, kindOf, matchCombos, needOf, pickable, propPick, readsOf, teamPicks, usable } from './match-plan';
import type { FootballPlanTeams } from './types';
import type { PlanPick } from './plan';

const pk = (key: string, out: string, p: number, x: Partial<PlanPick> = {}): PlanPick => ({
  id: `${key}#${out}#${x.selection ?? ''}`, sport: 'football', match: 'football:m', event: 'A vs B', league: 'L', title: `${key} ${out}`, start: '2026-12-22T20:00Z',
  book: 'Ticket', price: 0, p, ev: 0, rel: 45, ref: { sport: 'football', match: 'm', key, out, start: '2026-12-22T20:00Z' }, ...x
});
const shot = (who: string, p: number, side: 'a' | 'b' | null = 'a') => pk('wmx|Realiza 1 o más remates|', 'yes', p, { selection: who, side });
const pool = [pk('moneyline|0||', 'a', 0.55), pk('double|0||', '1x', 0.78), pk('total|0||1.5', 'over', 0.76), pk('total|0||2.5', 'over', 0.52), pk('btts|0||', 'yes', 0.53),
  shot('Uno', 0.7), shot('Dos', 0.6), shot('Tres', 0.65, 'b'), shot('Cuatro', 0.5, 'b')];

describe('plan de un partido', () => {
  it('salen combinadas que a la cuota pedida ya compensan, sin quedarse muy cortas', () => {
    for (const target of [2, 3, 5]) {
      const list = matchCombos(pool, target);
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) {
        expect(c.need).toBeLessThanOrEqual(target + 0.01);
        expect(c.need).toBeGreaterThan(target * 0.79);
        expect(c.legs.length).toBeGreaterThan(1);
        expect(c.p * c.need).toBeGreaterThanOrEqual(1.02 - 1e-9);
      }
    }
  });
  it('una selección de cada cosa y ninguna que ya vaya dentro de otra', () => {
    for (const c of matchCombos(pool, 3, 9)) {
      const keys = c.legs.map(l => l.ref!.key);
      expect(keys.includes('moneyline|0||') && keys.includes('double|0||')).toBe(false);
      expect(keys.filter(k => k.startsWith('total|')).length).toBeLessThan(2);
      const who = c.legs.map(l => l.selection).filter(Boolean);
      expect(new Set(who).size).toBe(who.length);
    }
  });
  it('variadas, y del número de selecciones que se pida', () => {
    const list = matchCombos(pool, 3);
    expect(list[0].legs.some(l => list[1].legs.includes(l))).toBe(false);
    const three = matchCombos(pool, 4, 3, 3);
    expect(three.length).toBeGreaterThan(0);
    expect(three.every(c => c.legs.length === 3)).toBe(true);
  });
  it('fuera lo que no se sabe cuánto va ligado, lo que se puede devolver y lo que se paga mal', () => {
    expect(usable(pk('corners|1||4.5', 'over', 0.5))).toBe(false);
    expect(usable(pk('total|0||2', 'over', 0.6))).toBe(false);
    expect(usable(shot('Sin equipo', 0.6, null))).toBe(false);
    expect(usable(pk('btts|0||', 'yes', 0.5, { book: 'Winamax', price: 1.6, ev: -0.2, rel: 70 }))).toBe(false);
    expect(usable(pk('btts|0||', 'yes', 0.5))).toBe(true);
    expect(matchCombos([pk('btts|0||', 'yes', 0.5)], 2)).toEqual([]);
  });
  it('con la cuota de la casa: compensa sólo desde la que se pide, y con dudas si es sólo estadística', () => {
    const c = matchCombos(pool, 3)[0];
    expect(judge(c, c.need).level).toBe('doubt');
    expect(judge({ ...c, legs: c.legs.map(l => ({ ...l, rel: 70 })) }, c.need).level).toBe('good');
    expect(judge(c, c.need * 0.97).level).toBe('fair');
    expect(judge(c, c.need * 0.8).level).toBe('bad');
    expect(judge(c, c.need * 2)).toMatchObject({ level: 'doubt', odd: true });
    expect(needOf(0.143)).toBe(7.14);
    expect(draftOf(c, 3.1)).toMatchObject({ odds: 3.1, legs: c.legs.map(l => ({ odds: 0, ref: l.ref })) });
  });
  it('las de jugador, con su equipo y sin cuota inventada', () => {
    const l = { match: 'm', date: '2026-12-22T20:00Z', league: 'seriea' as never, leagueName: 'L', home: { id: '1', name: 'A', logo: '' }, away: { id: '2', name: 'B', logo: '' }, team: 'B', teamLogo: '', player: 'Uno', playerId: '9', starter: true, stat: 'shots' as const, n: 2, p: 0.5, pModel: 0.5, hits: 6, played: 10, odds: null };
    expect(propPick(l)).toMatchObject({ side: 'b', price: 0, book: 'Ticket', rel: 45 });
    expect(usable(propPick(l))).toBe(true);
  });
});

const prof = (f: number, c: number) => ({ games: 16, f, c, venue: { n: 8, f, c } });
const row = (key: string, out: 'over' | 'under', p: number, usual: number, side: 'a' | 'b' | null = null) => ({ key, out, side, line: Number(key.split('|')[3]), title: key, market: 'x', selection: 'y', p, pModel: p, usual });
const teams: FootballPlanTeams = { goals: null, stats: [
  { stat: 'corners', name: 'Córners', what: 'córners', avg: 5, a: 6.5, b: 5, games: 16, prof: { a: prof(6, 4), b: prof(5, 6) }, lines: [row('corners|0||9.5', 'over', 0.65, 0.5), row('corners|0||9.5', 'under', 0.35, 0.5), row('team_corners|0|a|5.5', 'over', 0.6, 0.4, 'a')] },
  { stat: 'cards', name: 'Tarjetas', what: 'tarjetas', avg: 2, a: 2, b: 2.1, games: 16, prof: { a: prof(2, 2), b: prof(2, 2) }, lines: [row('cards|0||3.5', 'over', 0.57, 0.56), row('team_cards|0|a|1.5', 'over', 0.59, 0.59, 'a')] }
] };
const game = { id: 'm', date: '2026-12-29T19:30Z', leagueName: 'L', home: { name: 'Hull City', short: 'Hull' }, away: { name: 'Leeds United', short: 'Leeds' } };

describe('el plan sale de lo que hacen los equipos', () => {
  const lines = teamPicks(teams, game);
  it('sin cuotas: córners con tarjetas, con su probabilidad y por qué', () => {
    const find = (k: string) => lines.find(l => l.ref!.key === k && l.ref!.out === 'over')!;
    const c = find('corners|0||9.5'), t = find('cards|0||3.5'), j = joinLegs([c, t], lines);
    expect(j).toMatchObject({ loose: false, clash: false });
    expect(j.p).toBeCloseTo(0.65 * 0.57, 1);
    expect(find('team_corners|0|a|5.5').note).toBe('hace 6,0 por partido y a Leeds le hacen 6,0: se esperan 6,5');
    expect(t.rel).toBeLessThan(c.rel);
    expect(lines.every(l => l.price === 0 && pickable(l))).toBe(true);
    expect(joinLegs([c, lines.find(l => l.ref!.out === 'under')!], lines).clash).toBe(true);
  });
  it('propone lo propio de este partido y una sola línea de cada estadística', () => {
    const [first] = matchCombos(lines, 3);
    expect(first.legs.map(kindOf).sort()).toEqual(['cards', 'corners']);
    expect(first.legs.find(l => kindOf(l) === 'corners')!.lean).toBeGreaterThan(0.1);
  });
  it('dice en qué se sale de un partido normal, y sólo si se sale', () => {
    expect(readsOf(teams, null, game).map(r => r.text)).toEqual(['Más córners de lo normal: se esperan 11,5 y en esta liga lo normal son 10,0']);
    expect(readsOf(null, null, game)).toEqual([]);
  });
});
