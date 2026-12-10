// Los juegos de la app de esports. LoL viene de lolesports; CS2, Valorant y Dota 2, de Liquipedia (server/services/esports/liquipedia.js).
import type { EsportGame, MatchEvent } from './types';

export const GAMES: EsportGame[] = ['lol', 'cs2', 'valorant', 'dota2'];
export const GAME_NAME: Record<EsportGame, string> = { lol: 'LoL', cs2: 'CS2', valorant: 'Valorant', dota2: 'Dota 2' };
// Wiki de Liquipedia de cada juego, para citar la fuente con su enlace
export const pediaWiki = (g: Exclude<EsportGame, 'lol'>) => ({ cs2: 'counterstrike', valorant: 'valorant', dota2: 'dota2' })[g];

export const isGame = (s: string | null | undefined): s is Exclude<EsportGame, 'lol'> => s === 'cs2' || s === 'valorant' || s === 'dota2';
// El juego de un partido por su identificador («cs2-1796893200-g2-esports-…»); sin prefijo es de LoL
export const gameOfId = (id: string | null | undefined): EsportGame => { const g = String(id || '').split('-')[0]; return isGame(g) ? g : 'lol'; };

// La competición como se apunta en la apuesta y se enseña en la ficha: con el juego delante («CS2 · PGL Major Singapore 2026»).
// En LoL se queda sin él, como siempre, para no cambiar las apuestas de antes
export const leagueTag = (m: Pick<MatchEvent, 'game' | 'league'>) => (m.game ? `${GAME_NAME[m.game]} · ${m.league}` : m.league);
