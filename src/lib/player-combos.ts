// Combinadas de jugadores de fútbol (pantalla Recomendaciones → «Combinadas de jugadores»): con las líneas de jugador de todos los
// partidos del día (remates, remates a puerta, faltas hechas y recibidas; comboLegs de server/services/football/props.js, el modelo de
// «Remates y faltas» con lo que hizo cada jugador en sus últimos partidos), con la cuota de la casa o, si no la tiene o se elige, con la
// cuota justa del modelo; las combinadas más probables que llegan a una cuota. Antes salían sólo las líneas de jugador que pasaban los
// filtros de las recomendaciones (casa y modelo de acuerdo), y había días con una. Dos tipos:
// - Entre partidos: una selección por partido y todas de la misma casa (bestComboOneBook del plan). Se juegan como una combinada normal
//   y su cuota es el producto exacto.
// - De un solo partido («Crear apuesta» de la casa): varios jugadores del mismo partido, uno por jugador. La casa calcula su propia cuota
//   para esas, normalmente más baja que el producto, así que la cuota que sale es una referencia.
// En los dos casos la probabilidad es el producto de las de cada selección: se dan por independientes (jugadores distintos).
// Puro: pruebas en player-combos.test.ts
import { bestComboOneBook, type PlanPick } from './plan';
import { PROP_STATS } from './football-props';
import type { FootballComboLeg } from './types';

// Las cuotas a las que se buscan, y lo que tiene que cumplir cada selección: las mismas reglas del plan (fiabilidad 45, valor esperado
// de −10 % o más, cuota de 1,10 a 15) y, además, que acierte al menos 1 de cada 3 veces (una de 15 con un 7 % hunde la combinada)
export const COMBO_TARGETS = [2, 3, 5, 10] as const;
export const MAX_COMBOS = 3;
export const MAX_BUILDER_LEGS = 4;
const MIN_REL = 45, MIN_EV = -0.1, MIN_P = 0.33;

// Una línea de jugador en la forma del plan. fair: con la cuota justa del modelo (1 / probabilidad) aunque la casa la tenga; sin casa
// (book vacío), para buscarla en la web de la casa. La fiabilidad sale de cuántos partidos suyos hay (5 o más, si no no llega aquí)
export function legOf(l: FootballComboLeg, fair = false): PlanPick {
  const cfg = PROP_STATS.find(s => s.value === l.stat)!;
  const market = cfg.winamax(l.n), odds = fair ? null : l.odds;
  // Sin la casa, la del modelo (la mezclada con la casa sólo tiene sentido con su cuota)
  const pr = odds ? l.p : l.pModel;
  const price = odds?.price ?? Math.round((1 / pr) * 100) / 100;
  return {
    id: `football:${l.match}:${l.stat}|${l.n}#${l.player}`, sport: 'football', match: `football:${l.match}`, event: `${l.home.name} vs ${l.away.name}`,
    league: l.leagueName, title: `${l.player}: ${l.n} o más ${cfg.what}`, start: l.date, book: odds?.book ?? '', price, p: pr,
    ev: odds ? l.p * odds.price - 1 : 0, rel: l.played >= 10 ? 70 : 55, market, selection: l.player,
    note: `${l.team} · lo hizo en ${l.hits} de sus ${l.played} últimos partidos${l.starter ? ' · titular' : ''}`,
    face: { name: l.player, ...(l.teamLogo.startsWith('https://') ? { badge: l.teamLogo } : {}) },
    // La misma clave que «Remates y faltas» al apuntarla: la resolución la reconoce
    ref: { sport: 'football', match: l.match, start: l.date, key: `wmx|${market}|`, out: 'yes' }
  };
}
// minEv: el valor esperado mínimo de cada selección. Con las cuotas de las casas, en las de jugador casi ninguna llega al −10 % del plan
// (las casas cobran mucho margen y las de «1 o más» pagan 1,20-1,30), y la pantalla se quedaba vacía: ahí se quita y se avisa de lo
// que se pierde de media (FootballPlayerCombos)
export const comboLeg = (p: PlanPick, minEv = MIN_EV) => p.rel >= MIN_REL && p.ev >= minEv && p.price >= 1.1 && p.price <= 15 && p.p >= MIN_P;
export const NO_EV = -Infinity;

const prob = (legs: PlanPick[]) => legs.reduce((a, l) => a * l.p, 1);
const price = (legs: PlanPick[]) => legs.reduce((a, l) => a * l.price, 1);
export interface PlayerCombo { legs: PlanPick[]; p: number; price: number; builder: boolean }
const comboOf = (legs: PlanPick[], builder: boolean): PlayerCombo => ({ legs, p: prob(legs), price: price(legs), builder });

// Entre partidos: la más probable que llega a la cuota y, quitando sus partidos, la siguiente, hasta MAX_COMBOS (no comparten partido)
export function crossCombos(legs: PlanPick[], target: number, max = MAX_COMBOS, minEv = MIN_EV): PlayerCombo[] {
  const out: PlayerCombo[] = [];
  let rest = legs.filter(l => comboLeg(l, minEv));
  while (out.length < max && rest.length) {
    const best = bestComboOneBook(rest, target);
    if (!best) break;
    out.push(comboOf(best, false));
    const used = new Set(best.map(l => l.match));
    rest = rest.filter(l => !used.has(l.match));
  }
  return out;
}

// De un solo partido: en cada partido, la más probable que llega a la cuota con jugadores distintos (como mucho MAX_BUILDER_LEGS) y de
// una sola casa; las MAX_COMBOS más probables de todos los partidos. selection es el nombre del jugador
export function builderCombos(legs: PlanPick[], target: number, max = MAX_COMBOS, minEv = MIN_EV): PlayerCombo[] {
  const byMatch = new Map<string, PlanPick[]>();
  for (const l of legs.filter(x => comboLeg(x, minEv))) byMatch.set(l.match, [...(byMatch.get(l.match) ?? []), l]);
  const out: PlayerCombo[] = [];
  for (const list of byMatch.values()) {
    // bestCombo pone una selección por «partido»: con el jugador como partido, una por jugador
    const byId = new Map(list.map(l => [l.id, l]));
    const asPlayers = list.map(l => ({ ...l, match: `${l.match}#${(l.selection || l.title).toLowerCase()}` }));
    const best = bestComboOneBook(asPlayers, target);
    if (best && best.length <= MAX_BUILDER_LEGS) out.push(comboOf(best.map(l => byId.get(l.id)!), true));
  }
  return out.sort((a, b) => b.p - a.p || a.legs.length - b.legs.length).slice(0, max);
}

// Lo que devuelve de media cada euro de estas combinadas según el modelo (probabilidad × cuota): por debajo de 1, se pierde
export const returnOf = (combos: PlayerCombo[]) => (combos.length ? combos.reduce((t, c) => t + c.p * c.price, 0) / combos.length : null);
