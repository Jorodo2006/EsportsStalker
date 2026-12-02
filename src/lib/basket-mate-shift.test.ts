import { describe, expect, it } from 'vitest';
import { mateShift, shiftCtx } from './basket-mate-shift';
import { project, type BasketCtx } from './basket-model';
import type { BasketLogGame, BasketTeamLogs } from './types';

const g = (i: number, min: number, pts = min / 2): BasketLogGame => ({
  id: `g${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}T02:00Z`, season: 2027, type: 'reg', home: true, opp: 'X', team: 'UTAH', teamId: '26',
  result: 'G', score: '', min, pts, reb: 5, ast: 3, stl: 1, blk: 0, tov: 2, fg3m: 1
});
const player = (id: string, name: string, games: BasketLogGame[]) => ({ id, name, pos: 'G', jersey: '', headshot: '', injury: null, games });
// 8 partidos del equipo. La estrella juega los 6 primeros (34 min) y falta en los 2 últimos; el suplente juega 20 min con ella y
// 30 sin ella; el de fondo (10 min) no es importante
const star = player('s', 'Star Uno', [0, 1, 2, 3, 4, 5].map(i => g(i, 34)));
const sub = player('p', 'Sub Dos', [0, 1, 2, 3, 4, 5].map(i => g(i, 20)).concat([g(6, 30), g(7, 30)]));
const deep = player('d', 'Fondo Tres', [0, 1, 2, 3, 4, 5, 6, 7].map(i => g(i, 10)));
const data: BasketTeamLogs = { currentSeason: 2027, players: [star, sub, deep] };
const DATE = '2026-11-20T02:00Z';

describe('«Sin X» en la proyección', () => {
  it('sube según los minutos que juega sin él, encogido por los pocos partidos sin él', () => {
    const r = mateShift(sub.games, data, '26', ['s'], DATE)!;
    // (30 + 1) / (20 + 1) = 1,476; 1 + 0,25 × 0,476 × 2 / (2 + 2) = 1,0595
    expect(r.f).toBeCloseTo(1.0595, 3);
    expect(r.mates).toEqual([{ id: 's', name: 'Star Uno', minWith: 20, minWithout: 30, n: 2 }]);
    expect(shiftCtx(r)).toEqual({ f: r.f, names: ['Uno'] });
  });
  it('un compañero que no es importante no cuenta', () => {
    expect(mateShift(sub.games, data, '26', ['d'], DATE)).toBeNull();
  });
  it('sin partidos sin él no hay nada que medir', () => {
    expect(mateShift(deep.games.slice(0, 6), data, '26', ['s'], DATE)).toBeNull();
  });
  it('el modelo lo aplica a puntos y no a robos', () => {
    const ctx: BasketCtx = { currentSeason: 2027, home: null, opp: null, injury: null };
    const shifted = { ...ctx, mateShift: { f: 1.06, names: ['Uno'] } };
    expect(project(sub.games, 'pts', shifted)!.mu / project(sub.games, 'pts', ctx)!.mu).toBeCloseTo(1.06, 5);
    expect(project(sub.games, 'stl', shifted)!.mu).toBeCloseTo(project(sub.games, 'stl', ctx)!.mu, 5);
    expect(project(sub.games, 'pts', shifted)!.factors.some(f => f.label === 'Sin Uno')).toBe(true);
  });
});
