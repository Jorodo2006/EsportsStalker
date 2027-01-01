import { describe, expect, it } from 'vitest';
import { lineFor, linesOf, parseOdds, propPredictions, propRows, streaks, valueOf } from './football-props';
import type { FootballPropPlayer, FootballProps } from './types';

// [fecha, rival, minutos, remates, a puerta, faltas hechas, faltas recibidas, titular]
const g = (shots: number, fouled = 1): FootballPropPlayer['games'][number] => ['2026-11-01', 'X', 90, shots, 1, 1, fouled, 1];
const player = (id: string, name: string, shots: number[], pShots: number[], extra: Partial<FootballPropPlayer> = {}): FootballPropPlayer => ({
  key: name.toLowerCase(), id, name, pos: 'F', lineup: null, apps: shots.length, min: 80, games: shots.map(s => g(s)),
  p: { shots: { mu: 2, rate90: 2.2, q: 0.9, lines: pShots } }, streak: {}, odds: {}, ...extra
});
const data: FootballProps = {
  ready: true,
  teams: [
    { side: 'home', id: '86', name: 'Real Madrid', logo: '', n: 10, confirmed: false, players: [
      player('1', 'Mbappe', [3, 2, 4, 2, 5, 0, 1, 2, 3, 1], [0.85, 0.6, 0.35], { streak: { shots: 2 }, odds: { 'shots|2': { price: 1.65, book: 'Winamax' } } }),
      player('2', 'Modric', [0, 1, 0], [0.4, 0.12, 0.03])
    ] },
    { side: 'away', id: '83', name: 'Barcelona', logo: '', n: 10, confirmed: true, players: [player('3', 'Lewandowski', [2, 2, 1, 3, 2], [0.8, 0.5, 0.25], { lineup: 'starter' })] }
  ]
};

describe('Jugadores: remates y faltas', () => {
  it('ordena por la probabilidad del modelo y cuenta los últimos N partidos', () => {
    const r = propRows(data, 'shots', 2, 5);
    expect(r.map(x => x.player.name)).toEqual(['Mbappe', 'Lewandowski', 'Modric']);
    // Mbappé, 2 o más en los 5 últimos: 3, 2, 4, 2, 5
    expect([r[0].hits, r[0].played, r[0].avg]).toEqual([5, 5, 3.2]);
    expect(r[0].fair).toBeCloseTo(1 / 0.6, 5);
    expect(r[0].odds).toEqual({ price: 1.65, book: 'Winamax' });
    // Con 10 partidos: 0 y 1 no llegan a 2
    expect(propRows(data, 'shots', 2, 10)[0].hits).toBe(7);
  });
  it('la racha sólo se enseña si llega a la línea elegida', () => {
    expect(propRows(data, 'shots', 2, 5)[0].streak).toBe(2);
    expect(propRows(data, 'shots', 3, 5)[0].streak).toBeNull();
    expect(streaks(data).map(s => [s.player.name, s.stat, s.n, s.p])).toEqual([['Mbappe', 'shots', 2, 0.6]]);
  });
  it('filtra por equipo', () => {
    expect(propRows(data, 'shots', 1, 5, 'away').map(x => x.player.name)).toEqual(['Lewandowski']);
  });
  it('el valor de una cuota escrita a mano', () => {
    expect(valueOf(0.6, 2)).toEqual({ ev: expect.closeTo(0.2, 5), verdict: 'value' });
    expect(valueOf(0.5, 2)!.verdict).toBe('fair');
    expect(valueOf(0.4, 2)!.verdict).toBe('none');
    expect(valueOf(0.4, 1)).toBeNull();
    expect([parseOdds('2,10'), parseOdds('1.5'), parseOdds('1'), parseOdds('abc')]).toEqual([2.1, 1.5, null, null]);
  });
  it('registra todas las líneas para medir el modelo: con la cuota de Winamax si la hay y, si no, a la cuota justa y sin casa', () => {
    const m = { id: 'laliga:1', date: '2026-12-01T20:00Z', leagueName: 'LaLiga', home: { name: 'Real Madrid' }, away: { name: 'Barcelona' } };
    const list = propPredictions(m, data);
    const two = list.find(x => x.key === 'fprop|shots|2|86|1')!;
    expect(two).toMatchObject({ out: 'yes', book: 'Winamax', price: 1.65, p: 0.6, title: 'Mbappe: 2 o más remates', group: 'Jugador · remates' });
    expect(two.ev).toBeCloseTo(0.6 * 1.65 - 1, 5);
    const one = list.find(x => x.key === 'fprop|shots|1|86|1')!;
    expect(one).toMatchObject({ book: '', ev: 0 });
    expect(one.price).toBeCloseTo(1 / 0.85, 5);
    // Modric a 3 o más: 3 %, entra; nada por debajo del 2 %
    expect(list.filter(x => x.key.endsWith('|86|2')).length).toBe(3);
  });
  it('las paradas: sólo el portero, con sus líneas hasta 6', () => {
    const keeper: FootballPropPlayer = { ...player('9', 'Courtois', [], []), pos: 'G', games: [4, 2, 5].map(v => ['2026-11-01', 'X', 90, 0, 0, 0, 0, 1, v]), p: { saves: { mu: 3.4, rate90: 3.4, q: 1, lines: [0.96, 0.85, 0.66, 0.44, 0.27, 0.15] } } };
    const d: FootballProps = { ...data, teams: [{ ...data.teams[0], players: [...data.teams[0].players, keeper] }] };
    const r = propRows(d, 'saves', 4, 5);
    expect(r.map(x => [x.player.name, x.p, x.hits, x.played])).toEqual([['Courtois', 0.44, 2, 3]]);
    expect(propRows(d, 'shots', 1, 5).some(x => x.player.name === 'Courtois')).toBe(false);
    expect(propPredictions({ id: 'laliga:1', date: '2026-12-01T20:00Z', leagueName: 'LaLiga', home: { name: 'A' }, away: { name: 'B' } }, d).filter(x => x.key.startsWith('fprop|saves|')).map(x => x.title)[2]).toBe('Courtois: 3 o más paradas');
  });
  it('al cambiar de estadística, la línea pasa a una que existe', () => {
    expect([lineFor('saves', 1, 'shots'), lineFor('saves', 5, 'saves'), lineFor('shots', 5, 'saves'), lineFor('fouls', 2, 'shots')]).toEqual([3, 5, 1, 2]);
    expect(linesOf('saves').length).toBe(6);
  });
});
