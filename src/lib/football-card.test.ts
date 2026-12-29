import { describe, expect, it } from 'vitest';
import { boxOf, byLeagueDay, foldsPost, goalsOf, hasScore, redsOf, scorersOf } from './football-card';
import { seenLive } from './score-fx';
import type { FootballEvent, FootballMatch } from './types';

const team = (id: string, score: number | null, pens: number | null = null) => ({ id, name: id, short: id, abbr: id, logo: '', color: null, alt: null, score, pens, winner: false, form: '', record: '', alts: [] });
const game = (o: Partial<FootballMatch> = {}, a: number | null = 0, b: number | null = 0, pens?: [number, number]): FootballMatch => ({
  id: 'x', league: 'seriea', leagueName: 'Serie A', date: '2026-12-19T19:45Z', state: 'in', status: "67'", off: false, stage: '', venue: '', city: '', incidents: [],
  home: team('h', a, pens?.[0]), away: team('a', b, pens?.[1]), ...o
});
const ev = (kind: FootballEvent['kind'], minute: string, t: string, player: string): FootballEvent => ({ kind, minute, team: t, player });

describe('la caja del centro', () => {
  const say = (o: Partial<FootballMatch>, pens?: [number, number]) => { const b = boxOf(game(o, 1, 1, pens), '21:00'); return `${b.big}|${b.sub}`; };
  it('dice cada estado', () => {
    expect(say({ state: 'pre', status: '' })).toBe('21:00|');
    expect(say({})).toBe("67'|2.ª parte");
    expect(say({ status: "45'+2'" })).toBe("45+2'|1.ª parte");
    expect(say({ status: 'Descanso' })).toBe('Descanso|');
    expect(say({ status: "Prórroga 105'+1'" })).toBe("105+1'|Prórroga");
    expect(say({ status: 'Prórroga' })).toBe('Prórroga|');
    expect(say({ status: 'Penaltis' }, [3, 2])).toBe('Pen. 3-2|Penaltis');
    expect(say({ status: 'Penaltis' })).toBe('Penaltis|');
    expect(say({ state: 'post', status: 'Final' })).toBe('Final|');
    expect(say({ state: 'post', status: 'Final (prórroga)' })).toBe('Final|Prórroga');
    expect(say({ state: 'post', status: 'Final (penaltis)' }, [4, 3])).toBe('Final|Pen. 4-3');
    expect(say({ state: 'post', status: 'Aplazado', off: true })).toBe('Aplazado|');
  });
  it('un aplazado no tiene marcador y un suspendido, el que llevaba', () => {
    expect(hasScore(game({ state: 'post', status: 'Aplazado', off: true }))).toBe(false);
    expect(hasScore(game({ state: 'post', status: 'Suspendido', off: true }, 1, 0))).toBe(true);
  });
});

describe('goleadores', () => {
  const roma = [ev('goal', "18'", 'a', 'Randal Kolo Muani'), ev('penalty', "42'", 'a', 'Dusan Vlahovic'), ev('goal', "79'", 'a', 'Francisco Conceição')];
  it('sólo salen si cuadran con el marcador; si la ficha no cuadra, vale la lista', () => {
    expect(goalsOf(game({}, 0, 3), roma)).toHaveLength(3);
    expect(goalsOf(game({}, 0, 3), roma.slice(1))).toBeNull();
    expect(goalsOf(game({}, 0, 3), roma.slice(1), roma)).toHaveLength(3);
    expect(goalsOf(game({}, 1, 2), roma)).toBeNull();
    expect(goalsOf(game({}, 0, 0), undefined, [])).toEqual([]);
  });
  it('con muchos, los dos últimos y cuántos más; el de propia puerta, en el que suma', () => {
    const s = scorersOf([...roma, ev('owngoal', "88'", 'a', 'Gianluca Mancini')], 'a');
    expect(s.text.replace(/\u00a0/g, ' ')).toBe("Conceição 79', Mancini 88' (p.p.)");
    expect(s.more).toBe(2);
    expect(s.all).toBe("Kolo Muani 18', Vlahovic 42' (p.), Conceição 79', Mancini 88' (p.p.)");
  });
  it('dos del mismo jugador van juntos', () => expect(scorersOf([ev('goal', "2'", 'a', 'Kylian Mbappé'), ev('goal', "45'+3'", 'a', 'Kylian Mbappé')], 'a').text.replace(/\u00a0/g, ' ')).toBe("Mbappé 2', 45+3'"));
  it('las rojas, de su equipo', () => expect(redsOf([ev('red', "60'", 'h', 'X'), ev('yellow', "61'", 'h', 'Y')], 'h')).toHaveLength(1));
});

it('un bloque por liga y día; dentro, en juego, próximos y terminados; arriba, la liga con algo en juego', () => {
  const g = (id: string, league: FootballMatch['league'], date: string, state: FootballMatch['state'], off = false) => game({ id, league, leagueName: league, date, state, off });
  const r = byLeagueDay([
    g('1', 'laliga', '2026-12-30T13:00Z', 'post'), g('2', 'laliga', '2026-12-30T20:00Z', 'pre'), g('3', 'premier', '2026-12-30T20:00Z', 'post'), g('4', 'premier', '2026-12-30T19:00Z', 'in'),
    g('5', 'premier', '2026-12-30T18:00Z', 'pre'), g('6', 'laliga', '2026-12-29T20:00Z', 'post'), g('7', 'laliga', '2026-12-30T10:00Z', 'post', true), g('8', 'laliga', '2026-12-29T23:30Z', 'pre')
  ], ['laliga', 'premier']);
  expect(r.map(x => [x.key, x.live])).toEqual([['premier:2026-12-30', 1], ['laliga:2026-12-29', 0], ['laliga:2026-12-30', 0]]);
  expect(r[0].runs.map(x => x.games.map(m => m.id))).toEqual([['4'], ['5'], ['3']]);
  expect(r[2].runs.map(x => x.games.map(m => m.id))).toEqual([['8', '2'], ['7', '1']]); // 23:30Z ya es el día 30 en España
  expect(r.map(foldsPost)).toEqual([true, false, true]); // plegados sólo donde queda algo
});

it('el gol sólo se celebra si se estaba mirando y no viene de una corrección', () => {
  const t = 1_800_000_000_000;
  expect(seenLive(t, t + 20e3, 0, 0)).toBe(true);
  expect(seenLive(t, t + 20e3, 0, t + 10e3)).toBe(false); // se volvió a la pestaña, o a tener red, entre las dos lecturas
  expect(seenLive(t, t + 20e3, t, 0)).toBe(false); // el marcador acababa de bajar
  expect(seenLive(t, t + 20e3, t - 60e3, 0)).toBe(true);
});
