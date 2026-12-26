// Las mejores recomendaciones de un partido de baloncesto (Resumen → Recomendaciones): una grande y hasta cuatro tarjetas, sin repetir
// jugador ni equipo. Las elige el servidor (server/services/basket/picks.js) y las que tienen valor se guardan al publicarse
// (bets.published_picks): lo que se ve y lo que se mide es lo mismo. Puro: pruebas en basket-best.test.ts. La simulación de
// Administración (server/services/bets/published.js) usa esta misma función
import type { BasketMarket } from './basket-model';
import { farAbove, isDoubtful, isGood, saneLine, type BasketPick } from './basket-picks';
import { LEAN_REL, MIN_PICK_EV } from './value';

export const MAX_BEST = 5;
// En grande, sólo cuotas entre estas dos (incluidas). Las que pagan más que la segunda van en tarjeta, con HIGH_TEXT
export const BIG_ODDS = { from: 1.5, to: 3 };
export const HIGH_TEXT = 'Cuota alta: falla más veces de las que acierta';

export { isGood };
export const isHigh = (x: BasketPick) => x.price > BIG_ODDS.to;
// La proyección va en contra de la apuesta: «Más de 224,5» con 215,5. Puede tener valor si la cuota paga de más, pero nunca en grande
export const isAgainst = (x: BasketPick) => x.mu != null && (x.side === 'over' ? x.mu < x.line : x.mu > x.line);
export const canBeBig = (x: BasketPick) => !farAbove(x) && !isAgainst(x) && x.price >= BIG_ODDS.from && x.price <= BIG_ODDS.to;

// De qué depende: el jugador; o los puntos de un equipo o del partido, y además hacia dónde. Total, equipo y cuarto en la misma dirección
// son la misma idea (si se anota mucho salen todas): sólo una, la de más valor de las que pueden ir en grande y salen a cuenta y, si no
// hay ninguna así, la de más valor, en tarjeta con sus avisos
const keysOf = (x: BasketPick) => (x.who ? [`p:${x.who.id}`] : [`t:${x.pointKind}`, `pts:${x.side}`]);

// top: la grande, la de más valor de las que pueden serlo (canBeBig). rest: primero las demás que salen a cuenta y luego, hasta cinco, las
// que más se acercan, que la pantalla enseña aparte como que no salen a cuenta. Si ninguna puede ir en grande, sólo tarjetas.
// doubt: las que tendrían valor pero se alejan demasiado de la casa. No son recomendaciones ni se publican
export function bestOf(lines: BasketPick[]): { top: BasketPick | null; rest: BasketPick[]; doubt: BasketPick[] } {
  let taken = new Set<string>();
  const byValue = (a: BasketPick, b: BasketPick) => b.ev - a.ev || b.rel.score - a.rel.score;
  const first = (x: BasketPick) => Number(!x.who && isGood(x) && canBeBig(x));
  const pickOne = (list: BasketPick[]) => list.sort((a, b) => first(b) - first(a) || byValue(a, b)).filter(x => {
    const ks = keysOf(x);
    if (ks.some(k => taken.has(k))) return false;
    for (const k of ks) taken.add(k);
    return true;
  }).sort(byValue);
  const sane = lines.filter(saneLine);
  const good = pickOne(sane.filter(isGood));
  // Con valor pero con un cálculo poco fiable no entra en ninguno de los dos grupos: está en «Ver todas»
  const near = pickOne(sane.filter(x => !farAbove(x) && x.ev < MIN_PICK_EV && x.rel.score >= LEAN_REL));
  const top = (good.length ? good : near).find(canBeBig) ?? null;
  taken = new Set();
  return { top, rest: [...good, ...near].filter(x => x !== top).slice(0, MAX_BEST - (top ? 1 : 0)), doubt: pickOne(sane.filter(isDoubtful)).slice(0, MAX_BEST) };
}

// Las estadísticas que suben y bajan con los puntos de su equipo (correlación medida de 0,1 o más: OWN de combo-corr.ts). Los rebotes,
// robos, tapones y pérdidas casi no, y dos jugadores entre sí tampoco
const WITH_POINTS: BasketMarket[] = ['pts', 'ast', 'fg3m', 'pra', 'pr', 'pa', 'ra'];
// Parejas que suelen ganar o perder juntas: los puntos del partido o de un equipo con lo que anota o reparte uno suyo, hacia el mismo lado
export function linkedPairs(list: BasketPick[]): [BasketPick, BasketPick][] {
  const sideOf = (x: BasketPick) => (x.who?.teamId === x.game.home.id ? 'home' : 'away');
  return list.filter(x => !x.who).flatMap(t => list.filter(x => x.who && x.side === t.side && x.marketKey && WITH_POINTS.includes(x.marketKey) && (t.pointKind === 'total' || t.pointKind === sideOf(x)))
    .map((x): [BasketPick, BasketPick] => [t, x]));
}
