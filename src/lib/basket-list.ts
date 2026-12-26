// Cómo se reparte la lista de partidos de baloncesto: uno destacado, los que quedan y los terminados. Puro: pruebas en basket-list.test.ts
import type { BasketGame, BasketSide } from './types';

const COMPACT_FROM = 8; // con más partidos, tarjetas compactas por liga
const byDate = (a: BasketGame, b: BasketGame) => +new Date(a.date) - +new Date(b.date);

export interface ListPlan { hero: BasketGame | null; live: BasketGame[]; next: BasketGame[]; done: BasketGame[]; compact: boolean }
// El destacado es el que está en juego (el que empezó antes) o, si no hay, el siguiente. Con sólo terminados no hay destacado
export function planList(games: BasketGame[]): ListPlan {
  const of = (s: BasketGame['state']) => games.filter(g => g.state === s).sort(byDate);
  const live = of('in'), next = of('pre'), hero = live[0] ?? next[0] ?? null;
  return { hero, live: live.filter(g => g !== hero), next: next.filter(g => g !== hero), done: of('post'), compact: games.length > COMPACT_FROM };
}

// En la NBA, la WNBA y la NBL el primer nombre alternativo es el apodo («Trail Blazers»); en las europeas es el nombre largo con el
// patrocinador, y el corto es el de siempre
export const teamLabel = (g: Pick<BasketGame, 'league'>, t: BasketSide) => (g.league === 'euroleague' || g.league === 'eurocup' ? t.name : t.alt?.[0] || t.name);

// El marcador como número, o null si no ha llegado: un hueco no es un 0
export const pointsOf = (t: BasketSide) => (t.score != null && t.score.trim() !== '' && Number.isFinite(Number(t.score)) ? Number(t.score) : null);
