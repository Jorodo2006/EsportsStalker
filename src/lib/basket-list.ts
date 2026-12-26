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

// En la NBA, la WNBA y la NBL el primer nombre alternativo es el apodo («Trail Blazers»); en las europeas es el nombre largo con el
// patrocinador, y el corto es el de siempre
export const teamLabel = (g: Pick<BasketGame, 'league'>, t: BasketSide) => (g.league === 'euroleague' || g.league === 'eurocup' ? t.name : t.alt?.[0] || t.name);

// El marcador como número, o null si no ha llegado: un hueco no es un 0
export const pointsOf = (t: BasketSide) => (t.score != null && t.score.trim() !== '' && Number.isFinite(Number(t.score)) ? Number(t.score) : null);
