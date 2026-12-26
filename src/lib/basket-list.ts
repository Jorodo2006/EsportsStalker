// Cómo se reparte la lista de partidos de baloncesto: uno destacado, los que quedan y los terminados. Puro: pruebas en basket-list.test.ts
import { madridDay } from './route';
import type { BasketGame, BasketLeagueId, BasketSide } from './types';

const COMPACT_FROM = 8; // con más partidos, tarjetas compactas por liga
const byDate = (a: BasketGame, b: BasketGame) => +new Date(a.date) - +new Date(b.date);

export interface ListPlan { hero: BasketGame | null; live: BasketGame[]; next: BasketGame[]; done: BasketGame[]; compact: boolean }
// El destacado es el que está en juego (el que empezó antes) o, si no hay, el siguiente. Con sólo terminados no hay destacado
export function planList(games: BasketGame[]): ListPlan {
  const of = (s: BasketGame['state']) => games.filter(g => g.state === s).sort(byDate);
  const live = of('in'), next = of('pre'), hero = live[0] ?? next[0] ?? null;
  return { hero, live: live.filter(g => g !== hero), next: next.filter(g => g !== hero), done: of('post'), compact: games.length > COMPACT_FROM };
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
// Un bloque por liga (y, por jornada, por día de la liga), en el orden de las ligas y primero los que tienen algo en juego.
// late: el día de España al que pasan los de madrugada, si la jornada cambia de día
export function groupGames(games: BasketGame[], by: 'league' | 'round', order: BasketLeagueId[]): GameGroup[] {
  const map = new Map<string, GameGroup>();
  for (const g of [...games].sort((a, b) => Number(b.state === 'in') - Number(a.state === 'in') || byDate(a, b))) {
    const day = by === 'round' ? roundDay(g) : null, key = day ? `${g.league}:${day}` : g.league, spain = madridDay(g.date);
    const x = map.get(key) ?? { key, league: g.league, day, games: [], live: 0, late: null };
    x.games.push(g);
    if (g.state === 'in') x.live++;
    if (day && spain > day) x.late = spain;
    map.set(key, x);
  }
  return [...map.values()].sort((a, b) => Number(b.live > 0) - Number(a.live > 0) || order.indexOf(a.league) - order.indexOf(b.league) || (a.day ?? '').localeCompare(b.day ?? ''));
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
// que no identifican: Hawks y Kings también son de la NBA, y Phoenix y United no dicen la ciudad
const NBL_FULL = ['4', '9', '8', '5'];
export const teamLabel = (g: Pick<BasketGame, 'league'>, t: BasketSide) =>
  (european(g.league) || (g.league === 'nbl' && NBL_FULL.includes(t.id)) ? teamName(g.league, t) : t.alt?.[0] || t.name);

// El marcador como número, o null si no ha llegado: un hueco no es un 0
export const pointsOf = (t: BasketSide) => (t.score != null && t.score.trim() !== '' && Number.isFinite(Number(t.score)) ? Number(t.score) : null);
