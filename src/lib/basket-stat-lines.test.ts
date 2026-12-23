// Líneas sin cuota leída: escalones de verdad, la probabilidad del modelo y nada de quien no juega
import { describe, expect, it } from 'vitest';
import { scanLine } from './basket-model';
import { playerContexts } from './basket-picks';
import { statLines, STEPS } from './basket-stat-lines';
import type { BasketGame, BasketLeagueGames, BasketLogGame, BasketTeamLogs } from './types';

const wave = (base: number, amp: number, i: number) => Math.max(0, Math.round(base + amp * Math.sin(i * 1.7)));
const log = (i: number, min: number): BasketLogGame => ({
  id: `g${i}`, date: new Date(Date.UTC(2026, 9, 22) + i * 2 * 864e5).toISOString(), season: 2027, type: 'reg', home: i % 2 === 0, opp: i % 5 ? 'X' : 'LAL', team: 'DEN', teamId: '7',
  result: 'G', score: '', min, pts: wave(26, 7, i), reb: wave(11, 3, i), ast: wave(9, 3, i), stl: 1, blk: 0, tov: 2, fg3m: wave(2, 1.5, i)
});
const player = (id: string, name: string, min = 34) => ({ id, name, pos: 'C', jersey: '1', headshot: '', injury: null, games: Array.from({ length: 30 }, (_, i) => log(i, min)).reverse() });
const home: BasketTeamLogs = { currentSeason: 2027, players: [player('j', 'Nikola Jokic'), player('b', 'Uno Banquillo', 8)] };
const side = (id: string, abbr: string) => ({ id, abbr, name: abbr, logo: '', score: null }) as unknown as BasketGame['home'];
const game: BasketGame = { id: 'm1', league: 'nba', date: '2026-12-23T02:00:00Z', state: 'pre', status: '', clock: '', home: side('7', 'DEN'), away: side('13', 'LAL') };

describe('statLines', () => {
  const lines = statLines(game, { home, injuries: [] });
  it('sólo escalones que existen en la casa, y nunca «menos» de un jugador', () => {
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) { expect(l.side).toBe('over'); expect(STEPS[l.marketKey!]).toContain(l.line + 0.5); }
    expect(lines.some(l => l.title === 'Jokic: 10 o más rebotes')).toBe(true);
    expect(lines.some(l => l.marketKey === 'ast' && l.line === 3.5)).toBe(false);
  });
  it('la probabilidad es la del analizador, sin subirla por la racha', () => {
    const { p, ctx } = playerContexts(game, 'home', home, []).find(x => x.p.id === 'j')!;
    for (const l of lines) expect(l.p).toBe(scanLine(p.games, l.marketKey!, l.line, 'over', ctx)!.p);
  });
  it('dice por qué: proyección, racha y rival', () => {
    expect(lines[0].note).toMatch(/proyecta [\d,]+ en \d+ min · \d+ de sus últimos 10 \(\d de 5\) · contra LAL, \d de 5/);
  });
  it('fuera quien juega poco y quien es baja', () => {
    expect(lines.some(l => l.who?.id === 'b')).toBe(false);
    expect(statLines(game, { home, injuries: [{ playerId: 'j', status: 'Out' } as never] })).toHaveLength(0);
  });
  it('puntos de equipo alrededor de lo proyectado, a los dos lados', () => {
    const t = { abbr: '', name: '', logo: '' };
    const games = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, date: new Date(Date.UTC(2026, 11, 20) - i * 864e5).toISOString(), season: 2027, type: 'reg', home: { id: i % 2 ? '7' : '13', pts: wave(116, 9, i), q: [] }, away: { id: i % 2 ? '13' : '7', pts: wave(112, 9, i + 3), q: [] } }));
    const team = statLines(game, { league: { currentSeason: 2027, teams: { 7: t, 13: t }, games } as unknown as BasketLeagueGames, injuries: [] });
    expect(new Set(team.map(l => l.pointKind))).toEqual(new Set(['total', 'away', 'home']));
    expect(new Set(team.map(l => l.side)).size).toBe(2);
  });
});
