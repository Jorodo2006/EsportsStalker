import { describe, expect, it } from 'vitest';
import { analyze } from './basket-model';
import { playerContexts } from './basket-picks';
import { basketWhy, footballPlayerWhy, footballTeamWhy, mmaWhy, streakOf, type LastGame } from './pick-reasons';
import type { BasketGame, BasketLeagueGames, BasketLogGame, BasketTeamLogs, FootballDetail, FootballProps, MmaFighterCard } from './types';

const PTS = [12, 14, 9, 11, 10, 5, 6, 12, 8, 13]; // el más reciente primero
const log = (i: number): BasketLogGame => ({ id: `g${i}`, date: new Date(Date.UTC(2026, 11, 20) - i * 2 * 864e5).toISOString(), season: 2027, type: 'reg', home: i % 2 === 0, opp: i % 5 === 2 ? 'NY' : 'X', team: 'SA', teamId: '24',
  result: 'G', score: '', min: 28, pts: PTS[i % 10], reb: 4, ast: 3, stl: 1, blk: 0, tov: 1, fg3m: 2 });
const away: BasketTeamLogs = { currentSeason: 2027, players: [{ id: 'v', name: 'Devin Vassell', pos: 'G', jersey: '24', headshot: '', injury: null, games: Array.from({ length: 20 }, (_, i) => log(i)) }] };
const side = (id: string, abbr: string) => ({ id, abbr, name: abbr, logo: '', score: null }) as unknown as BasketGame['home'];
const game: BasketGame = { id: 'm', league: 'nba', date: '2026-12-25T17:00:00Z', state: 'pre', status: '', clock: '', home: side('18', 'NY'), away: side('24', 'SA') };
const t = { abbr: 'T', name: 'T', logo: '' };
const league = { currentSeason: 2027, teams: { 18: t, 24: t, 1: t }, games: Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, date: new Date(Date.UTC(2026, 11, 22) - i * 864e5 / 2).toISOString(), season: 2027, type: 'reg',
  home: { id: i % 2 ? '18' : '1', pts: 110, q: [] }, away: { id: i % 2 ? '1' : '24', pts: i % 2 ? 125 : 112, q: [] } })) } as unknown as BasketLeagueGames;
const D = { away, league, injuries: [] };
const text = (w: ReturnType<typeof basketWhy>, label: string) => w?.reasons.find(r => r.label === label);

describe('por qué de una línea de jugador de baloncesto', () => {
  const over = basketWhy(game, 'player|Puntos|devin vassell|9.5', 'over', D), under = basketWhy(game, 'player|Puntos|devin vassell|9.5', 'under', D);
  it('los últimos 5, con lo que hizo y si habría salido', () => {
    expect(over!.forms[0].games.map(g => [g.v, g.ok])).toEqual([['12', true], ['14', true], ['9', false], ['11', true], ['10', true]]);
    expect(text(over, 'Forma')!.text).toMatch(/^habría salido en 4 de sus últimos 5 y en 6 de 10/);
  });
  it('la proyección es la del modelo, y en el «menos» lo mismo va al revés', () => {
    const { p, ctx } = playerContexts(game, 'away', away, [])[0], mu = analyze(p.games, 'pts', 9.5, {}, ctx)!.mu;
    expect(text(over, 'Proyección')!.text).toContain(`espera ${mu.toFixed(1).replace('.', ',')} `);
    expect(under!.forms[0].games.map(g => g.ok)).toEqual([false, false, true, false, false]);
    expect(text(over, 'Defensa')!.tone).toBe('up');
    expect(text(under, 'Defensa')!.tone).toBe('down');
  });
  it('la racha y la defensa del rival son información: no cambian la probabilidad', () => {
    expect(text(over, 'Racha')).toMatchObject({ tone: 'up', counts: false });
    expect(text(over, 'Defensa')).toMatchObject({ counts: false, text: expect.stringMatching(/^NY encaja 125,0/) });
  });
  it('sin el jugador, sin datos o con un mercado desconocido, nada', () => {
    expect(basketWhy(game, 'player|Puntos|otro cualquiera|9.5', 'over', D)).toBeNull();
    expect(basketWhy(game, 'player|Cosas|devin vassell|9.5', 'over', D)).toBeNull();
    expect(basketWhy(game, 'total|0||220.5', 'over', { injuries: [] })).toBeNull();
  });
});

it('puntos de los equipos: cada uno con sus últimos partidos', () => {
  const w = basketWhy(game, 'total|0||220.5', 'over', D)!;
  expect(w.forms.map(f => [f.name, f.games.length])).toEqual([['SA', 5], ['NY', 5]]);
  expect(w.reasons[0].label).toBe('Proyección');
  // SA: 112 + 110 = 222, por encima
  expect(w.forms[0].games.every(g => g.v === '222' && g.ok)).toBe(true);
  const s = basketWhy(game, 'moneyline|0||', 'b', D)!; // gana NY: que SA llegue ganando va en contra
  expect(s.forms[0].won).toBe(true);
  expect(s.reasons.map(r => r.tone)).toEqual(['down', 'down']);
});

it('racha: dos seguidos como poco, y una nula la corta', () => {
  const g = (...ok: (boolean | null)[]) => ok.map((x): LastGame => ({ v: '', ok: x, title: '' }));
  expect(streakOf(g(true, false))).toBeNull();
  expect(streakOf(g(null, true, true))).toBeNull();
  expect(streakOf(g(false, false, true))).toMatchObject({ tone: 'down', text: '2 partidos seguidos en los que no habría salido' });
  expect(streakOf(g(true, true, true))!.text).toMatch(/^al menos 3/);
});

it('fútbol: jugador por su mercado, y goles con los dos equipos', () => {
  const props = { ready: true, teams: [{ side: 'home', name: 'Everton', players: [{ name: 'Iliman Ndiaye', lineup: null, games: [['2026-12-20', 'Leeds', 90, 3, 1, 0, 2, 1], ['2026-12-14', 'Sunderland', 80, 1, 0, 1, 1, 1], ['2026-12-07', 'Fulham', 85, 2, 1, 0, 0, 1]], p: { shots: { mu: 2.1, rate90: 2, q: 0.9, lines: [] } } }] }, { side: 'away', name: 'Sunderland', players: [] }] } as unknown as FootballProps;
  const w = footballPlayerWhy(props, 'wmx|Realiza 2 o más remates|', 'I. Ndiaye')!;
  expect(w.forms[0].games.map(g => g.ok)).toEqual([true, false, true]);
  expect(w.reasons.find(r => r.label === 'Rival')!.text).toBe('contra Sunderland habría salido en 0 de 1');
  expect(footballPlayerWhy(props, 'wmx|Goleador|', 'I. Ndiaye')).toBeNull();
  const past = (score: string, result: string, i: number) => ({ id: `${i}`, date: '2026-12-01', result, score, home: true, league: '', opponent: { id: 'x', name: 'X', logo: '' } });
  const d = { match: { home: { id: '1', name: 'A' }, away: { id: '2', name: 'B' } }, form: { 1: [past('2-1', 'G', 1), past('0-1', 'P', 2), past('3-0', 'G', 3)], 2: [past('0-0', 'E', 4), past('1-3', 'P', 5), past('0-2', 'P', 6)] }, h2h: [] } as unknown as FootballDetail;
  expect(footballTeamWhy(d, 'total|0||2.5', 'over')!.forms.map(f => f.games.map(g => g.ok))).toEqual([[true, false, true], [false, true, false]]);
  // Gana A: que B llegue perdiendo va a favor. Con el empate no se dice nada
  expect(footballTeamWhy(d, 'moneyline|0||', 'a')!.reasons.map(r => r.tone)).toEqual(['flat', 'up']);
  expect(footballTeamWhy(d, 'moneyline|0||', 'x')!.reasons.every(r => r.tone === 'flat')).toBe(true);
  expect(footballTeamWhy(d, 'corners|0||9.5', 'over')).toBeNull();
});

it('MMA: cómo llega cada uno', () => {
  const card = (name: string, res: string) => ({ id: name, name, record: '10-2-0', rating: null, stats: {}, history: [...res].map((r, i) => ({ id: `${i}`, date: '2026-10-01', org: 'ufc', event: '', opponent: { id: 'z', name: 'Z' }, result: r, method: i < 2 ? 'dec' : 'ko', round: 3, time: '' })) }) as unknown as MmaFighterCard;
  const c = { a: card('Uno', 'GGGGP'), b: card('Dos', 'PPGPN') };
  expect(mmaWhy(c, 'moneyline|0||', 'a')!.reasons.map(r => r.tone)).toEqual(['up', 'up']);
  expect(mmaWhy(c, 'moneyline|0||', 'b')!.reasons.map(r => r.tone)).toEqual(['down', 'down']);
  expect(mmaWhy(c, 'distance|0||', 'yes')!.reasons[0]).toMatchObject({ tone: 'down', text: '2 de sus últimos 5 combates llegaron a la decisión' });
});
