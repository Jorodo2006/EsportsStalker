// Combinadas de jugadores de fútbol (pantalla Recomendaciones → «Combinadas de jugadores»): con las líneas de jugador que ya calcula el
// modelo (remates, remates a puerta, faltas hechas y recibidas, con la cuota de Winamax o Bet365; picks.js del servicio de fútbol),
// las combinadas más probables que llegan a una cuota. Dos tipos:
// - Entre partidos: una selección por partido y todas de la misma casa (bestComboOneBook del plan). Se juegan como una combinada normal
//   y su cuota es el producto exacto.
// - De un solo partido («Crear apuesta» de la casa): varios jugadores del mismo partido, uno por jugador. La casa calcula su propia cuota
//   para esas, normalmente más baja que el producto, así que la cuota que sale es una referencia.
// En los dos casos la probabilidad es el producto de las de cada selección: se dan por independientes (jugadores distintos).
// Puro: pruebas en player-combos.test.ts
import { bestComboOneBook, type PlanPick } from './plan';

// Las cuotas a las que se buscan, y lo que tiene que cumplir cada selección: las mismas reglas del plan (fiabilidad 45, valor esperado
// de −10 % o más, cuota de 1,10 a 15) y, además, que acierte al menos 1 de cada 3 veces (una de 15 con un 7 % hunde la combinada)
export const COMBO_TARGETS = [2, 3, 5, 10] as const;
export const MAX_COMBOS = 3;
export const MAX_BUILDER_LEGS = 4;
const MIN_REL = 45, MIN_EV = -0.1, MIN_P = 0.33;

// Las familias de jugador del modelo de fútbol con su estadística (sin «Goleador»: es otra cosa, con mucha menos probabilidad)
export const isPlayerFamily = (family: string) => /^Jugador · /.test(family);
export const comboLeg = (p: PlanPick) => p.rel >= MIN_REL && p.ev >= MIN_EV && p.price >= 1.1 && p.price <= 15 && p.p >= MIN_P;

const prob = (legs: PlanPick[]) => legs.reduce((a, l) => a * l.p, 1);
const price = (legs: PlanPick[]) => legs.reduce((a, l) => a * l.price, 1);
export interface PlayerCombo { legs: PlanPick[]; p: number; price: number; builder: boolean }
const comboOf = (legs: PlanPick[], builder: boolean): PlayerCombo => ({ legs, p: prob(legs), price: price(legs), builder });

// Entre partidos: la más probable que llega a la cuota y, quitando sus partidos, la siguiente, hasta MAX_COMBOS (no comparten partido)
export function crossCombos(legs: PlanPick[], target: number, max = MAX_COMBOS): PlayerCombo[] {
  const out: PlayerCombo[] = [];
  let rest = legs.filter(comboLeg);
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
export function builderCombos(legs: PlanPick[], target: number, max = MAX_COMBOS): PlayerCombo[] {
  const byMatch = new Map<string, PlanPick[]>();
  for (const l of legs.filter(comboLeg)) byMatch.set(l.match, [...(byMatch.get(l.match) ?? []), l]);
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
