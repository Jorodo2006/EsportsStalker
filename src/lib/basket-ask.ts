// «Pon tú la cuota» (baloncesto): las recomendaciones con valor en la última lectura, con la cuota que ve el usuario ahora. Las cuotas se
// mueven, así que se dice si sigue teniendo valor, más, menos o ya no, y desde qué cuota lo tendría, con el mismo cálculo que las
// recomendaciones (sideValue con el peso del modelo frente a la casa). Funciones puras, con pruebas en basket-ask.test.ts.
// No pregunta escaleras sin cuota leída: medido el 22-12-2026 con 18.912 escaleras de la NBA resueltas (docs/specs/08-baloncesto.md),
// en las que pagan 1,40 o más el modelo no aporta nada frente a la casa (peso óptimo 0) y, con la cuota de Bet365 como casa, ninguna
// cuota razonable tiene valor: la app diría siempre «Sin valor»
import type { BasketPick } from './basket-picks';
import { farAbove, pickVerdict } from './basket-picks';
import { devig, fairOdds, sideValue, tooFar } from './value';

// Lo que se quita a la fiabilidad cuando el modelo se aleja mucho de la casa, como en analyze (basket-model.ts)
const FAR_PENALTY = 10;

export type Verdict = 'BET' | 'LEAN' | 'PASS';
export interface PriceCheck { price: number; p: number; ev: number; pMarket: number; verdict: Verdict; far: boolean }

// La cuota que escribe el usuario: «1,85», «1.85». Fuera lo que no puede ser una cuota
export const parsePrice = (s: string) => {
  const v = Number(s.trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 1.01 && v <= 100 ? v : null;
};

// Una recomendación con otra cuota. La probabilidad de la casa se mueve con la cuota y con el mismo margen que tenía (la de antes por
// la cuota de antes entre la de ahora): con la misma cuota sale lo mismo que en la lista
export function repricePick(x: BasketPick, price: number): PriceCheck {
  const push = x.push ?? 0, w = x.w ?? 1;
  const q0 = x.pMarket ?? devig(x.price, null, x.kind === 'player').over!;
  const q = Math.min(0.99, Math.max(0.01, q0 * x.price / price));
  const v = sideValue(x.side, x.pModel * (1 - push), push, price, q, x.book, w);
  // La rebaja de fiabilidad por alejarse de la casa depende de la cuota: se quita la de antes y se pone la de ahora
  const wasFar = x.pMarket != null && tooFar(x.pModel, x.pMarket), far = tooFar(x.pModel, q);
  const rel = x.rel.score + (wasFar ? FAR_PENALTY : 0) - (far ? FAR_PENALTY : 0);
  const next = { ...x, price, p: v.p, ev: v.ev, pMarket: q, rel: { ...x.rel, score: rel } };
  return { price, p: v.p, ev: v.ev, pMarket: q, verdict: pickVerdict(next), far: farAbove(next) };
}

// Cómo cambia frente a la última lectura: más valor, el mismo, menos (pero aún vale) o ya no
export type Change = 'more' | 'same' | 'less' | 'gone';
export function changeOf(before: { ev: number }, after: PriceCheck): Change {
  if (after.verdict !== 'BET') return 'gone';
  const d = after.ev - before.ev;
  return d > 0.005 ? 'more' : d < -0.005 ? 'less' : 'same';
}

// La cuota más baja con la que sale «Apostar», hasta 15, de céntimo en céntimo. Con cuotas muy altas el modelo se aleja tanto de la
// casa que pierde fiabilidad: por eso se busca la primera, no se supone que todo lo de encima vale
export function minPrice(check: (price: number) => PriceCheck, from = 1.05): number | null {
  for (let c = Math.max(105, Math.floor(from * 100)); c <= 1500; c++) if (check(c / 100).verdict === 'BET') return c / 100;
  return null;
}

// Lo que se manda al cupón con la cuota escrita
export const withPrice = (x: BasketPick, c: PriceCheck): BasketPick => ({ ...x, price: c.price, p: c.p, ev: c.ev, pMarket: c.pMarket, fair: fairOdds(c.p, x.push), book: undefined });
