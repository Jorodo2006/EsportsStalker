// «Pon tú la cuota»: con la misma cuota sale lo mismo que en las recomendaciones, y con la cuota del usuario el cálculo es el de
// cualquier línea leída (scanLine con esa cuota)
import { describe, expect, it } from 'vitest';
import { askLines, askPrice, arrangeAsk, changeOf, minPrice, parsePrice, repricePick } from './basket-ask';
import { playerContexts, playerPicks } from './basket-picks';
import { scanLine } from './basket-model';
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

describe('líneas sin cuota', () => {
  const lines = askLines(game, 'home', data, odds, []);
  it('no repite la escalera que ya tiene cuota leída (25+ puntos = más de 24,5)', () => {
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some(x => x.marketKey === 'pts' && x.line === 24.5)).toBe(false);
    expect(lines.every(x => x.side === 'over' && x.selection.startsWith('Más de '))).toBe(true);
  });
  it('con la cuota del usuario, lo mismo que una línea leída con esa cuota', () => {
    const [{ p, ctx }] = playerContexts(game, 'home', data, []);
    for (const x of lines.slice(0, 5)) {
      const r = scanLine(p.games, x.marketKey!, x.line, 'over', ctx, { over: 1.8, books: [{ over: 1.8 }] })!;
      expect(askPrice(x, 1.8).ev).toBeCloseTo(r.value!.ev, 6);
      expect(askPrice(x, 1.8).p).toBeCloseTo(r.value!.p, 6);
    }
  });
  it('la cuota mínima es la primera con «Apostar»', () => {
    for (const x of lines) {
      expect(x.minPrice).not.toBeNull();
      expect(askPrice(x, x.minPrice!).verdict).toBe('BET');
      if (x.minPrice! > 1.05) expect(askPrice(x, Math.round(x.minPrice! * 100 - 1) / 100).verdict).not.toBe('BET');
      // empezar a buscar más arriba no cambia nada: por debajo de esa cuota no podía haber valor
      expect(minPrice(c => askPrice(x, c), (1.02 - x.push) / x.p)).toBe(minPrice(c => askPrice(x, c)));
    }
  });
  it('en la lista, un escalón por jugador y mercado y dos mercados por jugador como mucho', () => {
    const list = arrangeAsk(lines);
    expect(list.length).toBeLessThanOrEqual(2);
    expect(new Set(list.map(x => x.marketKey)).size).toBe(list.length);
  });
  it('sin las de racha caliente y primero donde la app ve más que la racha', () => {
    const fake = lines.map((x, i) => ({ ...x, who: { ...x.who!, id: `p${i}` }, vsStreak: i * 0.01, streak: i === lines.length - 1 ? 'hot' as const : null }));
    const list = arrangeAsk(fake);
    expect(list.some(x => x.streak === 'hot')).toBe(false);
    expect(list.map(x => x.vsStreak)).toEqual([...list.map(x => x.vsStreak)].sort((a, b) => b - a));
  });
});
