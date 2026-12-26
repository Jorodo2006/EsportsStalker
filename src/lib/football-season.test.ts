import { describe, expect, it } from 'vitest';
import { compareTeams, ladderOf, leagueAverages, playerLines, playerRows, teamLines, teamRows } from '@/lib/football-season';
import type { FootballGroup, FootballSeasonStats } from '@/lib/types';

const team = (id: string, name: string, games: number, cf: number, ca: number, y: number, ya: number, log: number[][] = []) =>
  ({ id, name, logo: '', games, cornersFor: cf, cornersAgainst: ca, shots: games * 10, shotsOnTarget: games * 4, shotsAgainst: games * 9, yellow: y, yellowAgainst: ya, red: 0, fouls: 0, log });
const player = (id: string, name: string, t: string, games: number, shots: number, extra = {}) =>
  ({ id, name, team: t, games, starts: games, shots, shotsOnTarget: 0, goals: 0, assists: 0, fouls: 0, fouled: 0, yellow: 0, red: 0, log: [] as number[][], ...extra });

const stats: FootballSeasonStats = {
  season: '2026-27', games: 4, missing: 0,
  teams: [team('1', 'Newcastle Jets', 4, 30, 14, 5, 6), team('2', 'Sydney FC', 4, 16, 16, 11, 9)],
  players: [player('a', 'Brandon Borrello', '1', 4, 21), player('b', 'Suplente', '1', 1, 6), player('c', 'Ziereis', '2', 4, 2, { yellow: 2, red: 1 }), player('d', 'Álvaro', '2', 4, 8)]
};

describe('playerRows', () => {
  it('por tiros por partido, con un mínimo de partidos', () => {
    expect(playerRows(stats, 'shots', 3).map(p => p.name)).toEqual(['Brandon Borrello', 'Álvaro', 'Ziereis']);
    expect(playerRows(stats, 'shots', 1)[0].name).toBe('Suplente'); // 6 tiros en 1 partido
  });
  it('tarjetas: la roja cuenta como dos amarillas', () => {
    expect(playerRows(stats, 'cards', 1)[0]).toMatchObject({ name: 'Ziereis', value: 4 });
  });
  it('busca por jugador o equipo, sin acentos', () => {
    expect(playerRows(stats, 'shots', 1, 'alvaro').map(p => p.name)).toEqual(['Álvaro']);
    expect(playerRows(stats, 'shots', 1, 'sydney').map(p => p.name)).toEqual(['Álvaro', 'Ziereis']);
  });
});

describe('compareTeams y ladderOf', () => {
  const row = (id: string, rank: number | null, zone?: string, played = 4) => ({ rank, team: { id, name: id, abbr: '', logo: '' }, played, won: 2, drawn: 1, lost: 1, gf: 7, ga: 4, gd: 3, points: 7, zone: zone ? { color: '', text: zone } : null });
  const groups: FootballGroup[] = [{ name: '', rows: [row('1', 3)] }];
  const group = (c: ReturnType<typeof compareTeams>, title: string, i = 0) => c.cards.find(x => x.title === title)!.groups[i];
  it('medias por partido de cada equipo, con la misma escala y desde cero', () => {
    const c = compareTeams(stats, groups, '1', '2'), corners = group(c, 'Córners y faltas');
    expect(corners.rows.map(r => [r.part, r.value])).toEqual([[7.5, 11], [4, 8]]);
    expect(corners.max).toBeCloseTo(11 * 1.12);
    expect(group(compareTeams(stats, groups, '2', '1'), 'Córners y faltas').rows.map(r => r.value)).toEqual([8, 11]);
    expect(group(c, 'Tiros').max).toBe(group(c, 'Tiros', 1).max);
  });
  it('sin clasificación de uno, hueco y no un cero', () => {
    expect(group(compareTeams(stats, groups, '1', '2'), 'Goles').rows.map(r => r.value)).toEqual([1.75, null]);
  });
  it('sin datos de ninguno, sin tarjetas', () => {
    expect(compareTeams(undefined, undefined, '1', '2')).toMatchObject({ stand: { a: null, b: null }, cards: [], reds: { a: null, b: null } });
  });
  it('la tabla lleva los equipos y el descenso de cada liga', () => {
    const l = ladderOf([{ name: '', rows: [row('1', 1, 'Champions League'), row('2', 2), row('3', 3, 'Promoción de descenso'), row('4', 4, 'Descenso'), row('5', 5, 'Relegated')] }], '4', '1')!;
    expect(l.cells.map(c => c.zone)).toEqual([null, null, 'playoff', 'down', 'down']);
    expect([l.a, l.b]).toEqual([3, 0]);
  });
  it('sin tabla, en grupos distintos o sin empezar, no hay tabla de puestos', () => {
    expect(ladderOf(undefined, '1', '2')).toBeNull();
    expect(ladderOf([{ name: 'A', rows: [row('1', 1)] }, { name: 'B', rows: [row('2', 1)] }], '1', '2')).toBeNull();
    expect(ladderOf([{ name: '', rows: [row('1', null, undefined, 0), row('2', null, undefined, 0)] }], '1', '2')).toBeNull();
  });
});

describe('teamRows y leagueAverages', () => {
  it('córneres y tarjetas del partido por partido', () => {
    expect(teamRows(stats, 'corners')[0]).toMatchObject({ name: 'Newcastle Jets', value: 11 });
    expect(teamRows(stats, 'cards')[0]).toMatchObject({ name: 'Sydney FC', value: 5 });
  });
  it('medias de la liga', () => {
    const a = leagueAverages(stats);
    expect(a.games).toBe(4);
    expect(a.corners).toBeCloseTo((30 + 16) / 4);
  });
});

describe('líneas', () => {
  // remates de cada partido: Borrello 3, 0, 2, 4 (supera 1,5 en 3 de 4); Álvaro 2, 2, 2, 2 (4 de 4)
  const s: FootballSeasonStats = { ...stats, players: [
    player('a', 'Borrello', '1', 4, 9, { log: [[3, 1, 0, 0, 0], [0, 0, 1, 0, 0], [2, 1, 0, 0, 1], [4, 2, 0, 0, 0]] }),
    player('d', 'Álvaro', '2', 4, 8, { log: [[2, 0, 0, 0, 0], [2, 0, 0, 0, 0], [2, 0, 0, 0, 0], [2, 0, 0, 0, 0]] })
  ], teams: [team('1', 'Newcastle Jets', 3, 0, 0, 0, 0, [[6, 5, 1, 2, 10], [3, 4, 2, 2, 8], [8, 4, 0, 1, 12]]), team('2', 'Sydney FC', 1, 0, 0, 0, 0, [[2, 2, 3, 3, 5]])] };
  it('jugadores: en cuántos partidos supera la línea, ordenados por porcentaje', () => {
    const r = playerLines(s, 'shots', 1.5, 'over', 1);
    expect(r.map(p => [p.name, p.hits, p.n])).toEqual([['Álvaro', 4, 4], ['Borrello', 3, 4]]);
    expect(r[1].last.map(x => x.ok)).toEqual([true, false, true, true]);
  });
  it('menos de: lo contrario', () => {
    expect(playerLines(s, 'shots', 2.5, 'under', 1).map(p => [p.name, p.hits])).toEqual([['Álvaro', 4], ['Borrello', 2]]);
  });
  it('equipos: córneres del partido', () => {
    const r = teamLines(s, 'corners', 9.5, 'over');
    expect(r[0]).toMatchObject({ name: 'Newcastle Jets', hits: 2, n: 3 });
    expect(r[0].avg).toBeCloseTo((11 + 7 + 12) / 3);
  });
});
