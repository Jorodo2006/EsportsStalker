// «Pon tú la cuota»: con la misma cuota sale lo mismo que en las recomendaciones, y con otra se mueve como debe
import { describe, expect, it } from 'vitest';
import { changeOf, minPrice, parsePrice, repricePick } from './basket-ask';
import { playerPicks } from './basket-picks';
import type { BasketGame, BasketLogGame, BasketTeamLogs, MatchOdds } from './types';

const log = (i: number, s: Partial<BasketLogGame> = {}): BasketLogGame => ({
  id: `g${i}`, date: new Date(Date.UTC(2026, 9, 22) + i * 2 * 864e5).toISOString(), season: 2027, type: 'reg', home: i % 2 === 0, opp: 'X', team: 'DEN', teamId: '7',
  result: 'G', score: '', min: 34, pts: 0, reb: 0, ast: 0, stl: 1, blk: 0, tov: 2, fg3m: 0, ...s
});
// 30 partidos regulares, con algo de variación como uno de verdad
const wave = (base: number, amp: number, i: number) => Math.max(0, Math.round(base + amp * Math.sin(i * 1.7)));
const games = Array.from({ length: 30 }, (_, i) => log(i, { pts: wave(26, 7, i), reb: wave(11, 3, i), ast: wave(9, 3, i), fg3m: wave(2, 1.5, i) })).reverse();
const data: BasketTeamLogs = { currentSeason: 2027, players: [{ id: 'j', name: 'Nikola Jokic', pos: 'C', jersey: '15', headshot: '', injury: null, games }] };
const side = (id: string, abbr: string) => ({ id, abbr, name: abbr, logo: '', score: null }) as unknown as BasketGame['home'];
const game: BasketGame = { id: 'm1', league: 'nba', date: '2026-12-23T02:00:00Z', state: 'pre', status: '', clock: '', home: side('7', 'DEN'), away: side('13', 'LAL') };
const odds: MatchOdds = {
  books: ['Betway'], sources: {},
  markets: [{ key: 'player|Puntos|nikola jokic|24.5', group: 'Puntos · Nikola Jokic', period: 0, line: 24.5, main: false, outcomes: [
    { id: 'over', label: 'Más de 24.5', prices: { Betway: 1.7 } }, { id: 'under', label: 'Menos de 24.5', prices: { Betway: 2.1 } }
  ] }]
};

describe('parsePrice y changeOf', () => {
  it('lee la cuota con coma o punto y descarta lo que no lo es', () => {
    expect(parsePrice('1,85')).toBe(1.85);
    expect(parsePrice(' 2.1 ')).toBe(2.1);
    expect(parsePrice('1')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
  it('más, igual, menos o ya no', () => {
    const c = (ev: number, verdict: 'BET' | 'PASS' = 'BET') => ({ price: 2, p: 0.5, ev, pMarket: 0.5, verdict, far: false });
    expect(changeOf({ ev: 0.05 }, c(0.08))).toBe('more');
    expect(changeOf({ ev: 0.05 }, c(0.052))).toBe('same');
    expect(changeOf({ ev: 0.05 }, c(0.03))).toBe('less');
    expect(changeOf({ ev: 0.05 }, c(-0.01, 'PASS'))).toBe('gone');
  });
});

describe('repricePick', () => {
  const picks = playerPicks(game, 'home', data, odds, []);
  it('con la misma cuota da lo mismo que la recomendación', () => {
    expect(picks.length).toBe(2);
    for (const x of picks) {
      const r = repricePick(x, x.price);
      expect(r.ev).toBeCloseTo(x.ev, 6);
      expect(r.p).toBeCloseTo(x.p, 6);
      expect(r.pMarket).toBeCloseTo(x.pMarket!, 6);
    }
  });
  it('si la cuota sube hay más valor, y si baja, menos', () => {
    const x = picks.find(p => p.side === 'over')!;
    expect(repricePick(x, 1.9).ev).toBeGreaterThan(x.ev);
    expect(repricePick(x, 1.5).ev).toBeLessThan(x.ev);
    // la casa también se mueve: con más cuota, la casa da menos probabilidad
    expect(repricePick(x, 1.9).pMarket).toBeLessThan(x.pMarket!);
  });
});

it('si con la cuota escrita el modelo pasa a alejarse demasiado de la casa, no la recomienda y lo dice', () => {
  const x = { ...playerPicks(game, 'home', data, odds, [])[0], side: 'over', price: 1.8, p: 0.57, pModel: 0.68, pMarket: 0.525, w: 0.3, push: 0, rel: { score: 80, factors: [], warnings: [] } } as unknown as Parameters<typeof repricePick>[0];
  expect(repricePick(x, 1.85)).toMatchObject({ verdict: 'BET', far: false });
  expect(repricePick(x, 2.3)).toMatchObject({ verdict: 'PASS', far: true });
});

describe('minPrice', () => {
  const x = playerPicks(game, 'home', data, odds, []).find(p => p.side === 'over')!;
  it('la cuota mínima es la primera con «Apostar»', () => {
    const m = minPrice(c => repricePick(x, c));
    expect(m).not.toBeNull();
    expect(repricePick(x, m!).verdict).toBe('BET');
    expect(repricePick(x, Math.round(m! * 100 - 1) / 100).verdict).not.toBe('BET');
  });
});
