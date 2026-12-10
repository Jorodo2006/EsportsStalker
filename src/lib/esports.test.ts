import { describe, expect, it } from 'vitest';
import { gameOfId, leagueTag } from './esports';
import { oddsKey } from './odds-live';

describe('juegos de esports', () => {
  it('el juego sale del prefijo del identificador; sin prefijo es LoL', () => {
    expect(gameOfId('cs2-1796893200-g2-esports-ninjas-in-pyjamas')).toBe('cs2');
    expect(gameOfId('valorant-1-a-b')).toBe('valorant');
    expect(gameOfId('dota2-1-a-b')).toBe('dota2');
    expect(gameOfId('110853522735999347')).toBe('lol');
    expect(gameOfId(null)).toBe('lol');
  });
  it('la competición de la apuesta lleva el juego, salvo en LoL', () => {
    expect(leagueTag({ league: 'PGL Major Singapore 2026', game: 'cs2' })).toBe('CS2 · PGL Major Singapore 2026');
    expect(leagueTag({ league: 'LEC' })).toBe('LEC');
  });
  it('la clave de las cuotas lleva el juego igual que en el servidor (keyOf de bridge.js)', () => {
    const m = { a: { name: 'G2' }, b: { name: 'Fnatic' } };
    expect(oddsKey(m)).toBe('G2|Fnatic');
    expect(oddsKey({ ...m, game: 'cs2' })).toBe('G2|Fnatic|cs2');
  });
});
