// Cómo se reparte la lista de partidos de baloncesto: el destacado, las tandas por estado y los bloques. Puro: pruebas en basket-list.test.ts
import { tipOf } from './basket-names';
import { madridDay } from './route';
import type { BasketGame, BasketLeagueId, BasketSide } from './types';

const byDate = (a: BasketGame, b: BasketGame) => +new Date(tipOf(a)) - +new Date(tipOf(b));
const RANK = { in: 0, pre: 1, post: 2 };
const byState = (a: BasketGame, b: BasketGame) => RANK[a.state] - RANK[b.state] || byDate(a, b);

// El destacado: el primero que está en juego o, si no hay, el próximo. Con sólo terminados no hay
export const heroOf = (games: BasketGame[]): BasketGame | null => [...games].filter(g => g.state !== 'post').sort(byState)[0] ?? null;

// Las tandas de una lista, cada una en sus filas: las tarjetas por jugar llevan cuotas debajo y son más altas, y mezcladas dejaban huecos. En juego,
// próximos y terminados; por hora se respeta la hora y sólo se parte donde cambia el estado
export function runsOf(games: BasketGame[], hour = false): { state: BasketGame['state']; games: BasketGame[] }[] {
  const out: { state: BasketGame['state']; games: BasketGame[] }[] = [];
  for (const g of [...games].sort(hour ? (a, b) => byDate(a, b) || RANK[b.state] - RANK[a.state] : byState)) {
    const last = out[out.length - 1];
    if (last?.state === g.state) last.games.push(g); else out.push({ state: g.state, games: [g] });
  }
  return out;
}

// Cómo se agrupa la lista, a elección de quien la mira
export type GroupBy = 'league' | 'round' | 'hour';
// La jornada de un partido es su día en el país de la liga: el de la NBA de las 02:00 del domingo en España es de la del sábado
const ZONE: Partial<Record<BasketLeagueId, string>> = { nba: 'America/New_York', wnba: 'America/New_York', nbl: 'Australia/Sydney' };
export const roundDay = (g: Pick<BasketGame, 'league' | 'date'>) => new Date(g.date).toLocaleDateString('sv-SE', { timeZone: ZONE[g.league] ?? 'Europe/Madrid' });
// Los de la jornada de un día: los suyos y los de la madrugada siguiente. Los que están en juego de la jornada anterior también salen,
// aparte: de madrugada, al abrir la app en «hoy», son los que se están jugando
export function roundGames(day: string, today: BasketGame[], tomorrow: BasketGame[]) {
  return [...today.filter(g => roundDay(g) === day || g.state === 'in'), ...tomorrow.filter(g => roundDay(g) === day)];
}

export interface GameGroup { key: string; league: BasketLeagueId; day: string | null; games: BasketGame[]; live: number; late: string | null }
// Un bloque por liga (y, por jornada, por día de la liga), en el orden de las ligas: primero el del destacado, luego los que tienen
// algo en juego y al final los que ya han terminado.
// late: el día de España al que pasan los de madrugada, si la jornada cambia de día
export function groupGames(games: BasketGame[], by: 'league' | 'round', order: BasketLeagueId[]): GameGroup[] {
  const map = new Map<string, GameGroup>(), hero = heroOf(games);
  for (const g of [...games].sort(byState)) {
    const day = by === 'round' ? roundDay(g) : null, key = day ? `${g.league}:${day}` : g.league, spain = madridDay(g.date);
    const x = map.get(key) ?? { key, league: g.league, day, games: [], live: 0, late: null };
    x.games.push(g);
    if (g.state === 'in') x.live++;
    if (day && spain > day) x.late = spain;
    map.set(key, x);
  }
  const rank = (x: GameGroup) => (hero && x.games.includes(hero) ? 0 : 1 + RANK[x.games[0].state]);
  return [...map.values()].sort((a, b) => rank(a) - rank(b) || order.indexOf(a.league) - order.indexOf(b.league) || (a.day ?? '').localeCompare(b.day ?? ''));
}

// Nombres cortos que no dicen de qué equipo se habla. La Euroliga manda «Real», «Hapoel» o «Virtus», y en la EuroCup hay dos Roma: por el
// código del club, su nombre con la ciudad y sin el patrocinador. Sólo para enseñarlos: con `name` se guardan las cuotas, así que no se cambia
const CLUB: Record<string, string> = {
  MAD: 'Real Madrid', TEL: 'Maccabi Tel Aviv', HTA: 'Hapoel Tel Aviv', JER: 'Hapoel Jerusalem', RED: 'Crvena Zvezda', VIR: 'Virtus Bologna', BCR: 'Roma Basketball'
};
// Y los que suban otro año: si el corto es uno de estos, el largo de la fuente (con patrocinador, pero dice cuál es)
const VAGUE = /^(real|maccabi|hapoel|virtus|crvena|roma|olimpia|fortitudo|dinamo|sporting|united|city)$/i;
type Named = { id: string; name: string; alt?: string[] };
const european = (league: BasketLeagueId) => league === 'euroleague' || league === 'eurocup';
export const teamName = (league: BasketLeagueId, t: Named) => (!european(league) ? t.name : CLUB[t.id] ?? (VAGUE.test(t.name.trim()) ? t.alt?.[0] || t.name : t.name));

// El nombre para las tarjetas. En la NBA, la WNBA y la NBL el primer nombre alternativo es el apodo («Trail Blazers»). En la NBL hay cuatro
// que no identifican: Hawks y Kings también son de la NBA, y Phoenix y United no dicen la ciudad («South East Melbourne Phoenix» entero no cabe)
const NBL_FULL = ['4', '9', '5'], NBL_SHORT: Record<string, string> = { 8: 'SE Melbourne' };
export const teamLabel = (g: Pick<BasketGame, 'league'>, t: BasketSide) =>
  (g.league === 'nbl' && NBL_SHORT[t.id]) || (european(g.league) || (g.league === 'nbl' && NBL_FULL.includes(t.id)) ? teamName(g.league, t) : t.alt?.[0] || t.name);

// El marcador como número, o null si no ha llegado: un hueco no es un 0
export const pointsOf = (t: BasketSide) => (t.score != null && t.score.trim() !== '' && Number.isFinite(Number(t.score)) ? Number(t.score) : null);
