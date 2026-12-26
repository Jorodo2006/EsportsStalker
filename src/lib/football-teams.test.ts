import { describe, expect, it } from 'vitest';
import { lineHasValue, linesOf, picksOf, teamPredictions } from './football-teams';
import type { FootballTeamBoard, FootballTeamLine } from './types';

const line = (x: Partial<FootballTeamLine>): FootballTeamLine => ({
  id: `${x.key ?? 'team_shots|0|a|11.5'}#${x.dir ?? 'over'}`, key: 'team_shots|0|a|11.5', stat: 'shots', side: 'a', line: 11.5, dir: 'over', title: 't', market: 'm', selection: 'Más de 11.5', family: 'f',
  book: 'Winamax', price: 2, prices: { Winamax: 2 }, p: 0.52, pModel: 0.6, pMarket: 0.5, twoWay: true, fair: 1.92, ev: 0.04, rel: { score: 70, label: 'Alta', factors: [], warnings: [] } as FootballTeamLine['rel'], why: '', ...x
});
const board = (lines: FootballTeamLine[], picks: string[]): FootballTeamBoard => ({ ready: true, picks, stats: [{ stat: 'shots', name: 'Remates', what: 'remates', avg: 13, a: 14, b: 12, games: 15, prof: {} as never, lines }] });
const m = { id: '7', date: '2026-12-28T15:00:00Z', leagueName: 'Premier League', home: { name: 'A' }, away: { name: 'B' } };

describe('Equipos y partido de «Remates y faltas»', () => {
  it('tiene valor con un 2 % o más y 55 de fiabilidad', () => {
    expect(lineHasValue(line({}))).toBe(true);
    expect(lineHasValue(line({ ev: 0.01 }))).toBe(false);
    expect(lineHasValue(line({ rel: { ...line({}).rel!, score: 50 } }))).toBe(false);
    expect(lineHasValue(line({ ev: null, price: null, rel: null }))).toBe(false);
  });
  it('enseña las del lado y el sentido elegidos, sin las casi seguras', () => {
    const d = board([line({}), line({ key: 'x', p: 0.99 }), line({ key: 'y', dir: 'under' }), line({ key: 'z', side: null })], []);
    expect(linesOf(d, 'shots', 'a', 'over').map(l => l.key)).toEqual(['team_shots|0|a|11.5']);
    expect(linesOf(d, 'shots', null, 'over').map(l => l.key)).toEqual(['z']);
  });
  it('registra todas las de dos lados, pero con casa sólo las que se recomiendan', () => {
    const value = line({ src: { key: 'wmx|Número de tiros por A|total=11.5', out: 'over' } }), near = line({ key: 'team_shots|0|b|9.5', ev: -0.02 });
    const d = board([value, near, line({ key: 'shots|0||27.5', twoWay: false }), line({ key: 'shots|0||30.5', price: null, ev: null }), line({ key: 'corners|0||9.5' })], [value.id, near.id]);
    expect(picksOf(d).map(l => l.id)).toEqual([value.id, near.id]);
    expect(teamPredictions(m, d).map(x => [x.key, x.book, x.closeKey])).toEqual([['team_shots|0|a|11.5', 'Winamax', 'wmx|Número de tiros por A|total=11.5'], ['team_shots|0|b|9.5', '', undefined]]);
  });
});
