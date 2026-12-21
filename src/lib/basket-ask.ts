// «Pon tú la cuota» (baloncesto): la app pregunta la cuota que ve el usuario y dice si hay valor, con el mismo cálculo que las
// recomendaciones (sideValue con el peso del modelo frente a la casa). Dos casos:
//  - Una recomendación con valor en la última lectura: las cuotas se mueven, así que con la de ahora se dice si sigue teniendo valor,
//    más o menos (repricePick).
//  - Una línea de escalera («20+») que no tenemos leída: el modelo calcula su probabilidad sin casa y dice desde qué cuota le interesa
//    (askLines, askPrice, minPrice). La cuota que escribe el usuario hace de casa, como en Valorar una combinada.
// Medido el 22-12-2026 con 180.085 líneas de escalera de la NBA (ajuste 25-26, comprobación 26-27; docs/specs/08-baloncesto.md): sin
// casa, el modelo acierta lo que dice (dice 55 %, pasa 55 %; encogerlo no mejora). La racha no suma: cuando un jugador viene muy por
// encima de lo que dice el modelo, sale aún algo menos (2-3 puntos), y al revés. Por eso la racha se enseña, pero no sube la probabilidad.
// Funciones puras, con pruebas en basket-ask.test.ts
import { BASKET_MARKETS, playerLines, project, scanLine, type BasketMarket } from './basket-model';
import { GROUP_OF, MIN_MINUTES, MIN_PLAYED, farAbove, pickVerdict, playerContexts, whyPrefix, type BasketPick } from './basket-picks';
import type { BasketGame, BasketInjury, BasketTeamLogs, MatchOdds } from './types';
import { LADDER_POWER, devig, sideValue, tooFar } from './value';

// Los escalones de cada mercado, como las escaleras de las casas («20+» es «más de 19,5»)
export const LADDER: Partial<Record<BasketMarket, number[]>> = {
  pts: [10, 15, 20, 25, 30, 35, 40], reb: [4, 6, 8, 10, 12, 14], ast: [2, 4, 6, 8, 10, 12], fg3m: [1, 2, 3, 4, 5], pra: [15, 20, 25, 30, 35, 40, 45, 50]
};
// Sólo lo que tiene sentido preguntar: ni lo casi seguro (paga muy poco) ni lo muy improbable (donde peor se calcula)
const P_MIN = 0.45, P_MAX = 0.88;
// Sin fiabilidad de 55 no se recomienda a ninguna cuota (verdictOf): no tiene sentido preguntar
const REL_MIN = 55;
// Lo que se quita a la fiabilidad cuando el modelo se aleja mucho de la casa, como en analyze (basket-model.ts)
const FAR_PENALTY = 10;
// Racha: diferencia entre lo que pasó en los últimos 10 y lo que dice el modelo a partir de la que se avisa
const STREAK = 0.1;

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

// Una línea de escalera sin cuota leída
export interface AskLine extends BasketPick {
  push: number; w: number;
  played: number; last5: { n: number; won: number }; last10: { n: number; won: number };
  streak: 'hot' | 'cold' | null; // viene muy por encima (hot) o por debajo (cold) de lo que dice el modelo en los últimos 10
  vsStreak: number; // modelo − lo que pasó en los últimos 10: cuánto más ve la app que la racha
  minPrice: number | null; // desde qué cuota la app la llamaría «Apostar»
  usual: number; // lo que pagaría una casa que pensara como el modelo, con el margen de las escaleras (LADDER_POWER)
}

// La cuota de una escalera si la casa diera la misma probabilidad que el modelo: la inversa de quitar el margen con LADDER_POWER
export const usualPrice = (p: number) => Math.pow(p, -1 / LADDER_POWER);
// Cuánto más de lo normal tiene que pagar la casa para que haya valor: el modelo pesa menos que la casa, así que sin una cuota bastante
// por encima de la normal no lo hay. Cuanto menos haga falta, antes merece la pena mirar la cuota
export const needed = (x: AskLine) => (x.minPrice ?? Infinity) / x.usual - 1;

// Con la cuota del usuario como casa: una escalera sólo da el «más», así que su margen se quita como en las de las casas (LADDER_POWER)
export function askPrice(x: AskLine, price: number): PriceCheck {
  const q = devig(price, null, true).over!;
  const v = sideValue('over', x.pModel * (1 - x.push), x.push, price, q, undefined, x.w);
  const far = tooFar(x.pModel, q);
  const next = { ...x, price, p: v.p, ev: v.ev, pMarket: q, rel: { ...x.rel, score: x.rel.score - (far ? FAR_PENALTY : 0) } };
  return { price, p: v.p, ev: v.ev, pMarket: q, verdict: pickVerdict(next), far: farAbove(next) };
}

// La cuota más baja con la que sale «Apostar», hasta 15, de céntimo en céntimo. Con cuotas muy altas el modelo se aleja tanto de la
// casa que pierde fiabilidad: por eso se busca la primera, no se supone que todo lo de encima vale. from: por debajo seguro que no
// (con la probabilidad del modelo sin mezclar, el valor esperado no llega al 2 %): una jornada son miles de líneas y corre en el móvil
export function minPrice(check: (price: number) => PriceCheck, from = 1.05): number | null {
  for (let c = Math.max(105, Math.floor(from * 100)); c <= 1500; c++) if (check(c / 100).verdict === 'BET') return c / 100;
  return null;
}

// Las escaleras de los jugadores de un equipo que no tenemos leídas (en ninguna casa, a esa línea). Mismo contexto que playerPicks
export function askLines(game: BasketGame, side: 'home' | 'away', data: BasketTeamLogs, odds: MatchOdds | undefined, injuries: BasketInjury[]): AskLine[] {
  const out: AskLine[] = [];
  for (const { p, team, injury, shift, ctx } of playerContexts(game, side, data, injuries)) {
    const read = playerLines(odds, p.name);
    for (const [k, steps] of Object.entries(LADDER) as [BasketMarket, number[]][]) {
      const M = BASKET_MARKETS[k];
      const known = new Set((read[M.label] ?? []).filter(l => l.over).map(l => l.line));
      // Sólo los escalones cerca de su proyección: los demás quedan fuera de P_MIN…P_MAX y calcularlos todos tardaba en el móvil
      const P = project(p.games, k, ctx);
      if (!P) continue;
      for (const n of steps) {
        const line = n - 0.5;
        if (known.has(line)) continue; // ésa ya sale con su cuota en las recomendaciones
        if (line < P.mu - 1.8 * P.sigma || line > P.mu + 0.8 * P.sigma) continue;
        const r = scanLine(p.games, k, line, 'over', ctx);
        if (!r || r.played < MIN_PLAYED || r.projMin < MIN_MINUTES || r.p < P_MIN || r.p > P_MAX || r.rel.score < REL_MIN) continue;
        const pModel = r.p / Math.max(1e-9, 1 - r.push);
        const h10 = r.last10.n ? r.last10.won / r.last10.n : pModel;
        const x: AskLine = {
          id: `ask:${game.id}:${p.id}:${k}:${line}`, kind: 'player', game, group: GROUP_OF[k], side: 'over', line,
          title: `${p.name.split(' ').slice(1).join(' ') || p.name}: ${n}+ ${M.label.toLowerCase()}`,
          market: `${M.label} · ${p.name}`, selection: `Más de ${line}`,
          who: { id: p.id, name: p.name, headshot: p.headshot, teamId: team.id }, marketKey: k, period: null, pointKind: null,
          price: 0, p: r.p, pModel, pMarket: null, fair: (1 - r.push) / r.p, ev: 0, rel: r.rel, push: r.push, w: r.w,
          why: `${whyPrefix(ctx, shift, k)}Proyecta ${r.mu.toFixed(1).replace('.', ',')} · ${Math.round(r.projMin)} min`, injury,
          back: ctx.back ? { k: ctx.back, missed: ctx.missed ?? 0, debut: !!ctx.debut } : null,
          played: r.played, last5: r.last5, last10: r.last10,
          streak: r.last10.n >= 8 ? (h10 - pModel >= STREAK ? 'hot' : pModel - h10 >= STREAK ? 'cold' : null) : null, vsStreak: pModel - h10,
          minPrice: null, usual: usualPrice(pModel)
        };
        x.minPrice = minPrice(c => askPrice(x, c), (1.02 - r.push) / r.p);
        if (x.minPrice != null) out.push(x);
      }
    }
  }
  return out;
}

// Para la lista, donde la app ve más que la racha: de cada jugador y mercado, el escalón en que el modelo va más por encima de lo que
// pasó en los últimos 10, y como mucho dos mercados por jugador. Es lo único medido que apunta a valor escondido: en partidos pasados
// esas líneas salieron aún más de lo que decía el modelo (2-4 puntos), y una casa que siga la forma reciente las pagará más largas.
// Las de racha caliente (hot) no salen: salieron menos de lo que decía el modelo y la casa las pagará cortas
export function arrangeAsk(lines: AskLine[], max = 40): AskLine[] {
  const best = new Map<string, AskLine>();
  for (const x of lines) {
    if (x.streak === 'hot') continue;
    const k = `${x.game.id}|${x.who!.id}|${x.marketKey}`, b = best.get(k);
    if (!b || x.vsStreak > b.vsStreak || (x.vsStreak === b.vsStreak && needed(x) < needed(b))) best.set(k, x);
  }
  const per = new Map<string, number>();
  return [...best.values()]
    .sort((a, b) => b.vsStreak - a.vsStreak || b.rel.score - a.rel.score)
    .filter(x => { const k = `${x.game.id}|${x.who!.id}`, n = per.get(k) ?? 0; if (n >= 2) return false; per.set(k, n + 1); return true; })
    .slice(0, max);
}

// Lo que se manda al cupón con la cuota escrita: la de jugador con su clave, para que se resuelva sola
export const withPrice = (x: BasketPick, c: PriceCheck): BasketPick => ({ ...x, price: c.price, p: c.p, ev: c.ev, pMarket: c.pMarket, book: undefined });
