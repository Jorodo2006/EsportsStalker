import { describe, expect, it } from 'vitest';
import type { BasketGame, BasketSide } from './types';
import { groupGames, heroOf, pointsOf, roundDay, roundGames, runsOf, teamLabel, teamName } from './basket-list';

const side = (x: Partial<BasketSide> = {}): BasketSide => ({ id: '1', abbr: 'POR', name: 'Portland Trail Blazers', logo: '', score: null, record: '', ...x });
const game = (id: string, state: BasketGame['state'], hour: number): BasketGame => ({ id, league: 'nba', state, date: `2026-12-26T${String(hour).padStart(2, '0')}:00Z`, status: '', clock: '', home: side(), away: side() });

describe('el destacado y las tandas', () => {
  const ids = (l: ReturnType<typeof runsOf>) => l.map(r => [r.state, r.games.map(g => g.id)]);
  it('destaca el primero en juego; si no hay, el próximo; con sólo terminados, ninguno', () => {
    expect(heroOf([game('a', 'pre', 15), game('b', 'in', 17), game('c', 'in', 16), game('d', 'post', 1)])?.id).toBe('c');
    expect(heroOf([game('tarde', 'pre', 22), game('pronto', 'pre', 19)])?.id).toBe('pronto');
    expect([heroOf([game('a', 'post', 1)]), heroOf([])]).toEqual([null, null]);
  });
  it('en juego, próximos y terminados, cada uno en sus filas y por hora', () => {
    expect(ids(runsOf([game('f2', 'post', 3), game('p2', 'pre', 22), game('v', 'in', 17), game('p1', 'pre', 20), game('f1', 'post', 1)]))).toEqual([['in', ['v']], ['pre', ['p1', 'p2']], ['post', ['f1', 'f2']]]);
  });
  it('por hora manda la hora: sólo se parte donde cambia el estado', () => {
    expect(ids(runsOf([game('p', 'pre', 20), game('v', 'in', 17), game('f', 'post', 17), game('f1', 'post', 1)], true))).toEqual([['post', ['f1', 'f']], ['in', ['v']], ['pre', ['p']]]);
    expect(ids(runsOf([game('v1', 'in', 16), game('f', 'post', 17), game('v2', 'in', 18)], true))).toEqual([['in', ['v1']], ['post', ['f']], ['in', ['v2']]]);
  });
});

describe('agrupar por liga o por jornada', () => {
  const at = (id: string, league: BasketGame['league'], date: string, state: BasketGame['state'] = 'pre') => ({ ...game(id, state, 0), league, date });
  const sab = at('sab', 'nba', '2026-12-26T18:00Z'), noche = at('noche', 'nba', '2026-12-27T03:30Z'), dom = at('dom', 'nba', '2026-12-27T20:30Z');
  const nbl = at('nbl', 'nbl', '2026-12-27T04:00Z'), viernes = at('viernes', 'nba', '2026-12-26T03:30Z');
  it('la jornada es el día de la liga, no el de España', () => {
    expect([sab, noche, dom, nbl, viernes].map(roundDay)).toEqual(['2026-12-26', '2026-12-26', '2026-12-27', '2026-12-27', '2026-12-25']);
    expect(roundDay(at('e', 'euroleague', '2026-12-30T19:45:00Z'))).toBe('2026-12-30');
  });
  it('la jornada de un día lleva su madrugada y no la anterior, salvo lo que está en juego', () => {
    const ids = (l: BasketGame[]) => roundGames('2026-12-26', l, [noche, nbl, dom]).map(g => g.id);
    expect(ids([viernes, sab])).toEqual(['sab', 'noche']);
    expect(ids([{ ...viernes, state: 'in' }, sab])).toEqual(['viernes', 'sab', 'noche']);
  });
  it('por liga no parte la NBA aunque la NBL vaya en medio', () => {
    expect(groupGames([noche, nbl, dom], 'league', ['nba', 'nbl']).map(x => [x.key, x.games.map(g => g.id)])).toEqual([['nba', ['noche', 'dom']], ['nbl', ['nbl']]]);
  });
  it('por jornada separa los días y dice si acaba de madrugada', () => {
    expect(groupGames([dom, sab, noche], 'round', ['nba']).map(x => [x.key, x.late])).toEqual([['nba:2026-12-26', '2026-12-27'], ['nba:2026-12-27', null]]);
  });
  it('primero la liga del destacado y al final las que ya han terminado', () => {
    const eu = at('eu', 'euroleague', '2026-12-27T01:00Z');
    expect(groupGames([{ ...sab, state: 'post' as const }, nbl, eu], 'league', ['nba', 'euroleague', 'nbl']).map(x => x.league)).toEqual(['euroleague', 'nbl', 'nba']);
    expect(groupGames([dom, nbl], 'league', ['nba', 'nbl']).map(x => x.league)).toEqual(['nbl', 'nba']);
  });
  it('primero la liga con algo en juego', () => {
    expect(groupGames([sab, { ...nbl, state: 'in' }], 'league', ['nba', 'nbl']).map(x => [x.league, x.live])).toEqual([['nbl', 1], ['nba', 0]]);
  });
});

it('teamLabel: el apodo en la NBA y el nombre de siempre en Europa', () => {
  expect(teamLabel({ league: 'nba' }, side({ alt: ['Trail Blazers'] }))).toBe('Trail Blazers');
  expect(teamLabel({ league: 'euroleague' }, side({ name: 'Efes', alt: ['Anadolu Efes Istanbul'] }))).toBe('Efes');
  expect(teamLabel({ league: 'nbl' }, side({ alt: undefined }))).toBe('Portland Trail Blazers');
  expect(teamLabel({ league: 'nbl' }, side({ id: '8', name: 'South East Melbourne Phoenix', alt: ['Phoenix'] }))).toBe('SE Melbourne');
});

it('los nombres cortos que no identifican al equipo salen enteros', () => {
  const eu = (id: string, name: string, alt: string[] = []) => teamLabel({ league: 'euroleague' }, side({ id, name, alt }));
  expect([eu('MAD', 'Real', ['Real Madrid']), eu('TEL', 'Maccabi', ['Maccabi Rapyd Tel Aviv']), eu('HTA', 'Hapoel'), eu('PAN', 'Panathinaikos')]).toEqual(['Real Madrid', 'Maccabi Tel Aviv', 'Hapoel Tel Aviv', 'Panathinaikos']);
  // En la EuroCup hay dos Roma, y un club nuevo que no esté en la lista sale con el nombre largo de la fuente
  expect([teamName('eurocup', side({ id: 'BCR', name: 'Roma' })), teamName('eurocup', side({ id: 'MRO', name: 'Maxima Roma' })), eu('XXX', 'Hapoel', ['Hapoel Holon'])]).toEqual(['Roma Basketball', 'Maxima Roma', 'Hapoel Holon']);
  const nbl = (id: string, name: string, nick: string) => teamLabel({ league: 'nbl' }, side({ id, name, alt: [nick] }));
  expect([nbl('4', 'Illawarra Hawks', 'Hawks'), nbl('3', 'Cairns Taipans', 'Taipans')]).toEqual(['Illawarra Hawks', 'Taipans']);
  expect(teamName('nba', side({ id: 'MAD', name: 'Portland Trail Blazers' }))).toBe('Portland Trail Blazers');
});

it('pointsOf: un marcador que falta no es un 0', () => {
  expect([null, '', ' ', 'x', '0', '114'].map(score => pointsOf(side({ score })))).toEqual([null, null, null, null, 0, 114]);
});
